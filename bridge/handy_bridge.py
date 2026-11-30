"""Bridge opcional: recebe o atalho do navegador e pressiona as teclas no SO.

Uso:
    pip install -r bridge/requirements.txt
    python bridge/handy_bridge.py

O navegador não pode disparar hotkeys globais do sistema por segurança; este
pequeno servidor local faz essa ponte para o Handy (ou qualquer app com atalho).
"""

import json
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pyautogui

KEY_ALIASES = {
    "ctrl": "ctrl",
    "control": "ctrl",
    "alt": "alt",
    "shift": "shift",
    "win": "win",
    "cmd": "win",
    "enter": "enter",
    "space": "space",
    "esc": "esc",
    "escape": "esc",
}

SAFE_KEY = re.compile(r"^[a-z0-9]{1,12}$")


def parse_hotkey(value):
    """Converte 'ctrl+alt+h' em uma lista de teclas aceitas pelo pyautogui."""
    if not isinstance(value, str):
        raise ValueError("hotkey deve ser uma string")
    keys = [part.strip().lower() for part in value.split("+") if part.strip()]
    if not 1 <= len(keys) <= 5:
        raise ValueError("hotkey deve ter entre 1 e 5 teclas")
    resolved = []
    for key in keys:
        if not SAFE_KEY.match(key):
            raise ValueError(f"tecla inválida: {key}")
        resolved.append(KEY_ALIASES.get(key, key))
    return resolved


class Handler(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _reply(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        self._reply(200, {"status": "ok", "service": "handsfree-handy-bridge"})

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            data = json.loads(self.rfile.read(length) or b"{}")
            keys = parse_hotkey(data.get("hotkey"))
            pyautogui.hotkey(*keys) if len(keys) > 1 else pyautogui.press(keys[0])
            self._reply(200, {"status": "ok", "keys": keys})
        except Exception as error:
            self._reply(400, {"status": "error", "message": str(error)})

    def log_message(self, fmt, *args):
        print(f"[bridge] {fmt % args}")


if __name__ == "__main__":
    print("Bridge do Handy em http://127.0.0.1:8765 (Ctrl+C para sair)")
    ThreadingHTTPServer(("127.0.0.1", 8765), Handler).serve_forever()

/** Navegador simulado: páginas e buscas locais (sem iframes). */

export default function BrowserPanel({
  page,
  address,
  onAddressChange,
  onSubmit,
  onNavigate,
  onBack,
  onForward,
  canGoBack,
  canGoForward,
  onOpenExternal,
}) {
  return (
    <section className="panel browser-panel" aria-label="Navegador Web">
      <form className="address-bar" onSubmit={onSubmit}>
        <button
          type="button"
          className="button button--ghost"
          onClick={onBack}
          disabled={!canGoBack}
          title="Voltar página"
          aria-label="Voltar página"
        >
          ←
        </button>
        <button
          type="button"
          className="button button--ghost"
          onClick={onForward}
          disabled={!canGoForward}
          title="Avançar página"
          aria-label="Avançar página"
        >
          →
        </button>
        <button
          type="button"
          className="button button--ghost"
          onClick={() => onNavigate('inicio')}
          title="Página inicial"
        >
          Início
        </button>
        <input
          id="address-input"
          className="address-bar__input"
          value={address}
          onChange={(event) => onAddressChange(event.target.value)}
          placeholder="Digite ou dite uma URL / busca…"
          autoComplete="off"
          spellCheck="false"
        />
        <button type="submit" className="button button--primary">
          Ir
        </button>
      </form>

      <article className="browser-page">
        <header className="browser-page__header">
          <span className="browser-page__kind">
            {page.kind === 'search' ? 'busca' : page.kind === 'external' ? 'externo' : 'artigo'}
          </span>
          <h1>{page.title}</h1>
          <p>{page.subtitle}</p>
          <span className="browser-page__url">{page.url}</span>
          {page.kind === 'external' && (
            <button
              className="button button--primary"
              onClick={() => onOpenExternal(page.url)}
            >
              Abrir site real em nova aba
            </button>
          )}
        </header>

        {page.kind === 'search' && (
          <div className="search-results">
            {page.results.length ? (
              page.results.map((result) => (
                <button
                  key={result.id}
                  className="result-card"
                  onClick={() => onNavigate(result.id)}
                >
                  <strong>{result.title}</strong>
                  <span>{result.subtitle}</span>
                </button>
              ))
            ) : (
              <p className="empty-state">Nenhum resultado no acervo local.</p>
            )}
          </div>
        )}

        {page.sections?.map((section) => (
          <section key={section.heading} className="article-section">
            <h2>{section.heading}</h2>
            {section.paragraphs?.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {section.links?.length > 0 && (
              <div className="article-links">
                {section.links.map((link) => (
                  <button
                    key={link.to}
                    className="link-card"
                    onClick={() => onNavigate(link.to)}
                  >
                    {link.label} <span aria-hidden="true">→</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        ))}
      </article>
    </section>
  )
}

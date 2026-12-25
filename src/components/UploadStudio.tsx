import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { fetchUploadConfig, fetchUploadSession, fileToBase64, formatBytes, githubNativeUploadUrl, uploadWorkerUrl } from '../lib/upload'
import type { UploadConfig, UploadSession } from '../lib/upload'

interface UploadStudioProps {
  onClose: () => void
  exiting?: boolean
}

interface Preview {
  id: string
  file: File
  url: string
  kind: 'photo' | 'video'
}

interface UploadResult {
  pullRequestUrl: string
  branch: string
  files: string[]
}

const acceptedExtensions = '.jpg,.jpeg,.png,.webp,.avif,.tif,.tiff,.heic,.heif,.mp4,.mov,.m4v,.webm,.ogv,.avi,.mkv'
const videoExtensions = new Set(['mp4', 'mov', 'm4v', 'webm', 'ogv', 'avi', 'mkv'])

export function UploadStudio({ onClose, exiting = false }: UploadStudioProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const filesRef = useRef<Preview[]>([])
  const onCloseRef = useRef(onClose)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const submittingRef = useRef(false)
  const exitingRef = useRef(exiting)
  const [config, setConfig] = useState<UploadConfig | null>(null)
  const [session, setSession] = useState<UploadSession | null>(null)
  const [files, setFiles] = useState<Preview[]>([])
  const [loading, setLoading] = useState(true)
  const [dragActive, setDragActive] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<UploadResult | null>(null)
  const [error, setError] = useState(() => new URLSearchParams(window.location.search).get('upload') === 'error' ? 'La connexion GitHub a été refusée ou le dépôt n’est pas accessible.' : null)
  onCloseRef.current = onClose
  exitingRef.current = exiting
  submittingRef.current = submitting
  filesRef.current = files

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([fetchUploadConfig(controller.signal), fetchUploadSession(controller.signal)]).then(([nextConfig, nextSession]) => {
      setConfig(nextConfig)
      setSession(nextSession)
    }).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      setError(reason instanceof Error ? reason.message : 'Le service d’ajout est indisponible.')
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [])

  useEffect(() => () => {
    for (const preview of filesRef.current) URL.revokeObjectURL(preview.url)
  }, [])

  useLayoutEffect(() => {
    returnFocusRef.current = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus()
    function onKeyDown(event: KeyboardEvent) {
      if (exitingRef.current) {
        event.preventDefault()
        return
      }
      if (event.key === 'Escape' && !submittingRef.current) onCloseRef.current()
      if (event.key === 'Tab') {
        const focusable = [...(panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), [tabindex="0"]') ?? [])].filter((element) => element.getClientRects().length > 0)
        if (!focusable.length) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
      const target = returnFocusRef.current
      if (target?.isConnected) target.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    if (exiting) {
      const target = returnFocusRef.current
      if (target?.isConnected) target.focus({ preventScroll: true })
    } else if (document.activeElement !== panelRef.current && !panelRef.current?.contains(document.activeElement)) {
      panelRef.current?.focus({ preventScroll: true })
    }
  }, [exiting])

  function addFiles(incoming: File[]) {
    setError(null)
    setResult(null)
    const maxFiles = config?.maxFiles ?? 8
    const maxFileBytes = config?.maxFileBytes ?? 20 * 1024 * 1024
    const maxBatchBytes = config?.maxBatchBytes ?? 70 * 1024 * 1024
    if (files.length + incoming.length > maxFiles) {
      setError(`Vous pouvez ajouter ${maxFiles} fichiers au maximum par envoi.`)
      return
    }
    const total = files.reduce((sum, preview) => sum + preview.file.size, 0) + incoming.reduce((sum, file) => sum + file.size, 0)
    if (total > maxBatchBytes) {
      setError(`Ce lot dépasse ${formatBytes(maxBatchBytes)}. Réduisez le nombre de fichiers.`)
      return
    }
    const oversized = incoming.find((file) => file.size <= 0 || file.size > maxFileBytes)
    if (oversized) {
      setError(`${oversized.name} dépasse la limite de ${formatBytes(maxFileBytes)} par fichier.`)
      return
    }
    const previews = incoming.map((file): Preview => {
      const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
      return { id: crypto.randomUUID(), file, url: URL.createObjectURL(file), kind: file.type.startsWith('video/') || videoExtensions.has(extension) ? 'video' : 'photo' }
    })
    setFiles((current) => [...current, ...previews])
  }

  function removeFile(id: string) {
    const preview = files.find((item) => item.id === id)
    if (preview) URL.revokeObjectURL(preview.url)
    setFiles((current) => current.filter((item) => item.id !== id))
  }

  function connect() {
    const returnTo = `${window.location.origin}${window.location.pathname}${window.location.search}#studio`
    window.location.assign(`${uploadWorkerUrl}/auth/github/start?return_to=${encodeURIComponent(returnTo)}`)
  }

  async function logout() {
    if (!session?.csrfToken) return
    try {
      const response = await fetch(`${uploadWorkerUrl}/api/logout`, { method: 'POST', credentials: 'include', headers: { 'X-CSRF-Token': session.csrfToken } })
      if (!response.ok) throw new Error('Déconnexion impossible.')
      setSession({ authenticated: false })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Déconnexion impossible.')
    }
  }

  async function submit() {
    if (!session?.csrfToken || !files.length) return
    setSubmitting(true)
    setError(null)
    try {
      const payload = []
      for (const preview of files) {
        payload.push({ name: preview.file.name, type: preview.file.type || 'application/octet-stream', size: preview.file.size, contentBase64: await fileToBase64(preview.file) })
      }
      const response = await fetch(`${uploadWorkerUrl}/api/uploads`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': session.csrfToken },
        body: JSON.stringify({ files: payload }),
      })
      const body = await response.json() as UploadResult & { error?: string }
      if (!response.ok) throw new Error(body.error ?? `Échec de l’envoi (HTTP ${response.status}).`)
      setResult(body)
      for (const preview of files) URL.revokeObjectURL(preview.url)
      setFiles([])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Échec de l’envoi.')
    } finally {
      setSubmitting(false)
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragActive(false)
    addFiles([...event.dataTransfer.files])
  }

  const totalBytes = files.reduce((sum, preview) => sum + preview.file.size, 0)

  return (
    <div className={`upload-studio is-${exiting ? 'exiting' : 'entering'}`} aria-hidden={exiting || undefined} onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting && !exiting) onClose() }}>
      <div className="upload-studio__panel" ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="upload-title" tabIndex={-1}>
        <header className="upload-studio__header"><div><p className="eyebrow"><span /> FOCAL / Studio</p><h2 id="upload-title">Ajoutez vos médias</h2><p>Photos et vidéos, sans quitter le site.</p></div><button type="button" onClick={onClose} disabled={submitting} aria-label="Fermer le studio d’ajout">×</button></header>
        <div className="upload-studio__steps" aria-label="Étapes de publication"><span className="is-active">01 Sélection</span><span className={session?.authenticated ? 'is-active' : ''}>02 GitHub</span><span className={result ? 'is-active' : ''}>03 Pull request</span></div>
        <div className="upload-studio__content">
          {loading ? <div className="upload-studio__loading" role="status"><span />Connexion au service d’ajout…</div> : !config ? <div className="upload-studio__setup" role="status"><span>Configuration requise</span><h3>Le service sécurisé n’est pas encore connecté.</h3><p>Le Worker Cloudflare et la GitHub App doivent être configurés. En attendant, vous pouvez utiliser le téléverseur natif de GitHub.</p><a className="button button--accent" href={githubNativeUploadUrl} target="_blank" rel="noreferrer">Ouvrir le téléverseur GitHub ↗</a></div> : <>
            {result && <div className="upload-studio__success" role="status"><span>Pull request créée</span><h3>Vos médias sont prêts à être relus.</h3><p>La branche <code>{result.branch}</code> contient {result.files.length} fichier{result.files.length > 1 ? 's' : ''}. Après fusion, le workflow générera automatiquement les métadonnées et les dérivés.</p><a className="button button--accent" href={result.pullRequestUrl} target="_blank" rel="noreferrer">Voir la pull request ↗</a><button type="button" className="upload-studio__link" onClick={() => setResult(null)}>Préparer un autre envoi</button></div>}
            {!result && <>
              <div className={`upload-dropzone${dragActive ? ' is-dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragActive(true) }} onDragLeave={() => setDragActive(false)} onDrop={onDrop}>
                <input ref={inputRef} className="sr-only" type="file" multiple accept={acceptedExtensions} aria-label="Sélectionner des photos ou des vidéos" onChange={(event) => { addFiles([...(event.target.files ?? [])]); event.target.value = '' }} tabIndex={-1} />
                <span className="upload-dropzone__icon" aria-hidden="true">＋</span><h3>Déposez vos photos ou vidéos ici</h3><p>ou sélectionnez-les sur votre appareil</p><button type="button" className="button button--ghost" onClick={() => inputRef.current?.click()}>Parcourir les fichiers</button><small>{config.maxFiles} fichiers max · {formatBytes(config.maxFileBytes)} / fichier · {formatBytes(config.maxBatchBytes)} / lot</small>
              </div>
              {files.length > 0 && <div className="upload-files"><div className="upload-files__summary"><span>{files.length} fichier{files.length > 1 ? 's' : ''}</span><span>{formatBytes(totalBytes)}</span></div>{files.map((preview) => <article className="upload-file" key={preview.id}>{preview.kind === 'photo' ? <img src={preview.url} alt="" /> : <video src={preview.url} muted preload="metadata" playsInline aria-label={`Aperçu de ${preview.file.name}`} />}<div><strong>{preview.file.name}</strong><span>{preview.kind === 'photo' ? 'Photo' : 'Vidéo'} · {formatBytes(preview.file.size)}</span></div><button type="button" onClick={() => removeFile(preview.id)} aria-label={`Retirer ${preview.file.name}`}>×</button></article>)}</div>}
              <div className="upload-auth">
                {session?.authenticated ? <><div><span className="upload-auth__status" aria-hidden="true" /><p>Connecté en tant que <strong>{session.login}</strong><small>Session sécurisée par cookie HttpOnly chiffré</small></p></div><button type="button" className="upload-studio__link" onClick={() => void logout()}>Se déconnecter</button></> : <><div><h3>Autoriser la publication</h3><p>GitHub vérifie vos droits sur <strong>{config.repository}</strong>. Aucun token n’est exposé au site.</p></div><button type="button" className="button button--accent" onClick={connect}>Se connecter à GitHub <span aria-hidden="true">↗</span></button></>}
              </div>
              {error && <p className="upload-studio__error" role="alert">{error}</p>}
              <div className="upload-studio__submit"><p>Un commit et une pull request seront créés sur une nouvelle branche. Votre relecture reste nécessaire avant la mise en ligne.</p><button type="button" className="button button--accent" disabled={!session?.authenticated || !files.length || submitting} onClick={() => void submit()}>{submitting ? 'Création de la PR…' : 'Créer la pull request'} <span aria-hidden="true">↗</span></button></div>
            </>}
          </>}
          {error && config === null && <p className="upload-studio__error" role="alert">{error}</p>}
        </div>
        <footer className="upload-studio__footer"><span>HTTPS · AES-GCM · CSRF · aucun secret dans le bundle</span><a href={githubNativeUploadUrl} target="_blank" rel="noreferrer">Téléverseur GitHub classique ↗</a></footer>
      </div>
    </div>
  )
}

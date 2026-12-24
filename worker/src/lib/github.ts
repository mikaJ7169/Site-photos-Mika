import { mediaPathFor, type ValidatedUploadFile } from './files'
import { randomToken } from './security'

const githubApi = 'https://api.github.com'

export interface OAuthEnvironment {
  GITHUB_APP_CLIENT_ID: string
  GITHUB_APP_CLIENT_SECRET: string
}

export class GitHubError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export async function githubFetch<T extends object>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${githubApi}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  })
  const text = await response.text()
  let body: Record<string, unknown> = {}
  if (text) {
    try {
      body = JSON.parse(text) as Record<string, unknown>
    } catch {
      body = { message: text.slice(0, 300) }
    }
  }
  if (!response.ok) throw new GitHubError(response.status, String(body.message ?? `GitHub HTTP ${response.status}`))
  return body as unknown as T
}

export async function exchangeCodeForToken(code: string, redirectUri: string, env: OAuthEnvironment) {
  const response = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GITHUB_APP_CLIENT_ID,
      client_secret: env.GITHUB_APP_CLIENT_SECRET,
      code,
      redirect_uri: redirectUri,
    }),
  })
  const body = await response.json() as { access_token?: string; error_description?: string }
  if (!response.ok || !body.access_token) throw new GitHubError(401, body.error_description ?? 'Échange OAuth refusé.')
  return body.access_token
}

function repositoryPath(repository: string) {
  const parts = repository.split('/')
  if (parts.length !== 2 || parts.some((part) => !/^[a-zA-Z0-9_.-]+$/.test(part))) throw new GitHubError(500, 'GITHUB_REPOSITORY invalide.')
  return parts.map(encodeURIComponent).join('/')
}

export async function githubIdentity(token: string) {
  const user = await githubFetch<{ login?: string }>(token, '/user')
  if (!user.login) throw new GitHubError(401, 'Identité GitHub illisible.')
  return user.login
}

export async function assertRepositoryAccess(token: string, repository: string) {
  const repo = await githubFetch<{ default_branch?: string; permissions?: { push?: boolean } }>(token, `/repos/${repositoryPath(repository)}`)
  if (!repo.default_branch || repo.permissions?.push !== true) throw new GitHubError(403, 'Vous devez avoir le droit de push et installer la GitHub App sur ce dépôt.')
  return repo.default_branch
}

function encodeBranch(branch: string) {
  return branch.split('/').map(encodeURIComponent).join('/')
}

export async function createMediaPullRequest(token: string, repository: string, files: ValidatedUploadFile[]) {
  const baseBranch = await assertRepositoryAccess(token, repository)
  const repoPath = repositoryPath(repository)
  const baseRef = await githubFetch<{ object?: { sha?: string } }>(token, `/repos/${repoPath}/git/ref/heads/${encodeBranch(baseBranch)}`)
  const baseSha = baseRef.object?.sha
  if (!baseSha) throw new GitHubError(502, 'Référence Git de base illisible.')
  const baseCommit = await githubFetch<{ tree?: { sha?: string } }>(token, `/repos/${repoPath}/git/commits/${baseSha}`)
  const baseTreeSha = baseCommit.tree?.sha
  if (!baseTreeSha) throw new GitHubError(502, 'Arbre Git de base illisible.')
  const baseTree = await githubFetch<{ tree?: { path?: string }[]; truncated?: boolean }>(token, `/repos/${repoPath}/git/trees/${baseTreeSha}?recursive=1`)
  const existingPaths = new Set((baseTree.tree ?? []).map((entry) => entry.path).filter((path): path is string => Boolean(path)))
  const suffix = randomToken(6).slice(0, 10)
  const treeEntries: { path: string; mode: '100644'; type: 'blob'; sha: string }[] = []

  for (const file of files) {
    const blob = await githubFetch<{ sha?: string }>(token, `/repos/${repoPath}/git/blobs`, {
      method: 'POST',
      body: JSON.stringify({ content: file.contentBase64, encoding: 'base64' }),
    })
    if (!blob.sha) throw new GitHubError(502, `Blob Git illisible pour ${file.name}.`)
    const path = mediaPathFor(file.name, existingPaths, suffix, baseTree.truncated)
    existingPaths.add(path)
    treeEntries.push({ path, mode: '100644', type: 'blob', sha: blob.sha })
  }

  const tree = await githubFetch<{ sha?: string }>(token, `/repos/${repoPath}/git/trees`, {
    method: 'POST',
    body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries }),
  })
  if (!tree.sha) throw new GitHubError(502, 'Nouvel arbre Git illisible.')
  const commit = await githubFetch<{ sha?: string }>(token, `/repos/${repoPath}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({
      message: `Ajout de ${files.length} média${files.length > 1 ? 's' : ''} via FOCAL`,
      tree: tree.sha,
      parents: [baseSha],
    }),
  })
  if (!commit.sha) throw new GitHubError(502, 'Nouveau commit Git illisible.')
  const branch = `focal/upload-${Date.now()}-${suffix}`
  await githubFetch(token, `/repos/${repoPath}/git/refs`, {
    method: 'POST',
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }),
  })
  const pullRequest = await githubFetch<{ html_url?: string }>(token, `/repos/${repoPath}/pulls`, {
    method: 'POST',
    body: JSON.stringify({
      title: `Ajout de ${files.length} média${files.length > 1 ? 's' : ''} via FOCAL`,
      head: branch,
      base: baseBranch,
      body: `Upload envoyé depuis le studio FOCAL.\n\nFichiers :\n${treeEntries.map((entry) => `- \`${entry.path}\``).join('\n')}\n\nAprès relecture et fusion, le workflow génèrera les métadonnées et les dérivés.`,
    }),
  })
  if (!pullRequest.html_url) throw new GitHubError(502, 'URL de pull request absente. La branche créée est ' + branch)
  return { pullRequestUrl: pullRequest.html_url, branch, files: treeEntries.map((entry) => entry.path) }
}

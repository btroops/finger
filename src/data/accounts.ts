/**
 * 本地账号：账号与会话都保存在当前浏览器的 localStorage，没有后端、没有云端同步。
 * 密码不明文存储，保存的是「盐 + 摘要」；在支持 Web Crypto 的环境用 SHA-256，
 * 局域网 HTTP 等非安全上下文没有 subtle，退回确定性哈希作为本地门禁。
 * 这不是可用于重要密码的安全认证，请勿在多用户共用设备上使用。
 */

export interface Account {
  readonly username: string;
  readonly salt: string;
  readonly hash: string;
  readonly createdAt: number;
}

export type AccountResult = { readonly ok: true; readonly username: string } | { readonly ok: false; readonly error: string };

const ACCOUNTS_KEY = 'finger.accounts.v1';
const SESSION_KEY = 'finger.session.v1';
const USERNAME_PATTERN = /^[\w\u4e00-\u9fa5-]{2,20}$/;

function readAccounts(): Account[] {
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Account[]) : [];
  } catch {
    return [];
  }
}

function writeAccounts(accounts: readonly Account[]): void {
  window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

async function digest(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle !== undefined) {
    try {
      const bytes = await subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
    } catch {
      // 某些环境存在 subtle 但不可用，回退到本地哈希
    }
  }
  return fnv1a(text);
}

function newSalt(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export async function register(usernameInput: string, password: string): Promise<AccountResult> {
  const username = usernameInput.trim();
  if (!USERNAME_PATTERN.test(username)) {
    return { ok: false, error: '用户名需为 2–20 个字母、数字、下划线、横线或汉字' };
  }
  if (password.length < 6) {
    return { ok: false, error: '密码至少需要 6 个字符' };
  }

  const accounts = readAccounts();
  if (accounts.some((account) => account.username.toLowerCase() === username.toLowerCase())) {
    return { ok: false, error: '该用户名已存在' };
  }

  const salt = newSalt();
  const hash = await digest(`${salt}:${password}`);
  writeAccounts([...accounts, { username, salt, hash, createdAt: Date.now() }]);
  window.localStorage.setItem(SESSION_KEY, username);
  return { ok: true, username };
}

export async function login(usernameInput: string, password: string): Promise<AccountResult> {
  const username = usernameInput.trim();
  const account = readAccounts().find(
    (candidate) => candidate.username.toLowerCase() === username.toLowerCase(),
  );
  if (account === undefined) {
    return { ok: false, error: '用户不存在，请先注册' };
  }

  const hash = await digest(`${account.salt}:${password}`);
  if (hash !== account.hash) {
    return { ok: false, error: '密码不正确' };
  }

  window.localStorage.setItem(SESSION_KEY, account.username);
  return { ok: true, username: account.username };
}

export function currentUsername(): string | null {
  try {
    const username = window.localStorage.getItem(SESSION_KEY);
    if (username === null) return null;
    return readAccounts().some((account) => account.username === username) ? username : null;
  } catch {
    return null;
  }
}

export function logout(): void {
  window.localStorage.removeItem(SESSION_KEY);
}

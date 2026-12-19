import type { Account, Directory } from "./account-directory";
import { selectAccount } from "./account-directory";
import { accountClient, accountDirectory, activeSlot, directoryKey, sessionKey, supabase } from "./supabase";
import { sessionBoundary } from "./session-scope";
import { authErrorMessage } from "./auth-errors";

export type Login = { email: string; password: string };
export const directoryChanged = "agrocic:accounts";

function save(directory: Directory) {
  localStorage.setItem(directoryKey, JSON.stringify(directory));
  window.dispatchEvent(new Event(directoryChanged));
}

function forget(slot: string) {
  const key = sessionKey(slot);
  for (const suffix of ["", "-user", "-code-verifier"]) localStorage.removeItem(key + suffix);
}

// An expired session, a password reset or account deletion must never leave the
// previous user's extra accounts accessible to the next person signing in.
export function checkDirectoryOwner(id: string | null) {
  const directory = accountDirectory();
  if (directory.slot !== activeSlot || !directory.owner || directory.owner === id) return;
  directory.others.forEach(account => forget(account.slot));
  save({ slot: activeSlot, owner: "", others: [] });
}

function currentDirectory(owner: string) {
  const directory = accountDirectory();
  if (directory.slot !== activeSlot || (directory.owner && directory.owner !== owner) ||
      sessionBoundary.current().userId !== owner) {
    throw new Error("La cuenta activa cambió. Vuelve a abrir el menú.");
  }
  return directory;
}

function exclusive<T>(action: () => Promise<T>) {
  return navigator.locks ? navigator.locks.request(directoryKey, action) : action();
}

export function switchAccount(current: Account, target: Login | Account) {
  return exclusive(async () => {
    const directory = currentDirectory(current.id);
    const login = "password" in target;
    if (login && current.email.toLowerCase() === target.email.toLowerCase())
      throw new Error("Ya estás usando esta cuenta.");
    if (!login && !directory.others.some(a => a.slot === target.slot && a.id === target.id))
      throw new Error("La cuenta ya no está guardada.");
    const slot = login ? crypto.randomUUID() : target.slot;
    const client = accountClient(slot);
    let keep = !login;
    try {
      const { data, error } = login
        ? await client.auth.signInWithPassword(target)
        : await client.auth.getSession();
      if (error) throw new Error(authErrorMessage(error));
      const user = data.session?.user;
      if (!user || (!login && user.id !== target.id)) {
        throw new Error("La sesión venció. Vuelve a ingresar con tu correo y contraseña.");
      }
      // Authorize the destination using its own session, never the role in the menu.
      const profile = await client.rpc("my_account_profile");
      if (profile.error || profile.data?.id !== user.id)
        throw new Error("No pudimos verificar el acceso de esta cuenta. Comprueba tu conexión y que esté activa.");
      if (!localStorage.getItem(sessionKey(slot)))
        throw new Error("Permite el almacenamiento en este navegador para guardar otra cuenta.");
      const next = selectAccount(currentDirectory(current.id), current, {
        slot, id: user.id, email: user.email || target.email,
        name: profile.data.full_name, role: profile.data.role,
      });
      save(next);
      keep = true;
      // Reauthentication replaces a stale slot for the same person.
      for (const other of directory.others) {
        if (other.id === user.id && other.slot !== slot) forget(other.slot);
      }
      sessionBoundary.transition(null);
      window.location.replace(profile.data.role === "farmer" ? "/app" : "/panel");
    } finally {
      if (!keep) {
        await client.auth.signOut({ scope: "local" }).catch(() => {});
        forget(slot);
      }
      await client.auth.dispose();
    }
  });
}

async function closeOther(account: Account) {
  const client = accountClient(account.slot);
  try {
    await client.auth.signOut({ scope: "local" });
  } finally {
    await client.auth.dispose();
    forget(account.slot);
  }
}

export function removeAccount(owner: string, account: Account) {
  return exclusive(async () => {
    const directory = currentDirectory(owner);
    if (!directory.others.some(a => a.slot === account.slot && a.id === account.id)) return;
    await closeOther(account);
    const latest = currentDirectory(owner);
    save({ ...latest, others: latest.others.filter(a => a.slot !== account.slot) });
  });
}

export function signOutBrowser(owner: string) {
  return exclusive(async () => {
    const directory = currentDirectory(owner);
    await Promise.all(directory.others.map(closeOther));
    currentDirectory(owner);
    if (directory.others.length) save({ ...directory, others: [] });
    const { error } = await supabase().auth.signOut({ scope: "local" });
    if (error) throw error;
  });
}

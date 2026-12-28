import type { ApiClient } from "./api";
import {isPlanDraftForParcel} from "./fertilization-chat";

export type PendingFieldRecord = {
  id: string;
  userId: string;
  cropId: string;
  collection: "reports" | "activities";
  body: { id: string; title: string; [key: string]: unknown };
  photos?: { id: string; file: File }[];
  createdAt: number;
};

let connection: Promise<IDBDatabase> | undefined;

function database() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("agrocic-field", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("records").createIndex("user", "userId");
      request.result.createObjectStore("downloads");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}

async function transact<T>(storeName: "records" | "downloads", mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = run(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? request.error);
  });
}

const recordKey = ({ userId, id }: PendingFieldRecord) => [userId, id];
export const listPendingRecords = (userId: string) => transact<PendingFieldRecord[]>("records", "readonly", store => store.index("user").getAll(userId));
export const savePendingRecord = (record: PendingFieldRecord) => transact("records", "readwrite", store => store.put(record, recordKey(record)));
export const removePendingRecord = (record: PendingFieldRecord) => transact("records", "readwrite", store => store.delete(recordKey(record)));

export async function sendFieldRecord(client: Pick<ApiClient, "api" | "post">, record: PendingFieldRecord) {
  await client.post(`/crops/${record.cropId}/${record.collection}`, record.body);
  await Promise.all(record.photos?.map(({ id, file }) => {
    const body = new FormData();
    body.append("file", file);
    return client.api(`/reports/${record.id}/photos/${id}`, { method: "POST", body });
  }) ?? []);
}

export function offlineFieldPath(path: string) {
  return ["/me", "/crops?scope=own", "/catalog/crop-types", "/progress", "/library?q="].includes(path) ||
    /^\/crops\/[\da-f-]+\/(summary|agenda|plans|plan-versions|reports|activities)$/.test(path);
}

export const offlineDownload = <T>(userId: string, path: string) => transact<T | undefined>("downloads", "readonly", store => store.get([userId, path]));
export const saveOfflineDownload = (userId: string, path: string, value: unknown) => transact("downloads", "readwrite", store => store.put(value, [userId, path]));

export async function removeOfflineParcel(userId: string, cropId: string) {
  try {
    for(let i=localStorage.length-1;i>=0;i--){
      const key=localStorage.key(i);
      if(key&&isPlanDraftForParcel(key,userId,cropId))localStorage.removeItem(key);
    }
  }catch{/* The IndexedDB cleanup still runs if local storage is unavailable. */}
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(["records", "downloads"], "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    const records = transaction.objectStore("records").index("user").openCursor(userId);
    records.onsuccess = () => {
      const cursor = records.result;
      if (!cursor) return;
      if (cursor.value.cropId === cropId) cursor.delete();
      cursor.continue();
    };
    const downloads = transaction.objectStore("downloads");
    const prefix = `/crops/${cropId}/`;
    downloads.delete(IDBKeyRange.bound([userId, prefix], [userId, `${prefix}\uffff`]));
    const key = [userId, "/crops?scope=own"];
    const list = downloads.get(key);
    list.onsuccess = () => {
      if (Array.isArray(list.result)) downloads.put(list.result.filter(crop => crop.id !== cropId), key);
    };
  });
}

export async function prepareOfflineShell() {
  if (!("serviceWorker" in navigator)) return false;
  const registration = await navigator.serviceWorker.register("/field-offline.js");
  const worker = registration.active ?? (await navigator.serviceWorker.ready).active;
  if (!worker) return false;
  const assets = performance.getEntriesByType("resource").map(entry => entry.name);
  return new Promise<boolean>(resolve => {
    const channel = new MessageChannel();
    const timeout = window.setTimeout(() => { channel.port1.close(); resolve(false); }, 15_000);
    channel.port1.onmessage = event => {
      window.clearTimeout(timeout);
      channel.port1.close();
      resolve(event.data === true);
    };
    worker.postMessage({ type: "save-field-shell", assets }, [channel.port2]);
  });
}

import { AsyncLocalStorage } from "node:async_hooks";
const storage = new AsyncLocalStorage<Map<string, Promise<unknown>>>();
export function withPublicRequestCache<T>(callback: () => T): T {
 return storage.run(new Map(), callback);
}
export function cachedPublicRequest<T>(key: string, load: () => Promise<T>): Promise<T> {
 const cache=storage.getStore();
 if (!cache) return load();
 const existing=cache.get(key);
 if(existing) return existing as Promise<T>;
 const fresh=Promise.resolve().then(load);
 cache.set(key,fresh);
 return fresh;
}

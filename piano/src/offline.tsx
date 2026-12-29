import { useEffect, useState } from "react";

export const offlineTest =
  import.meta.env.MODE === "offline" &&
  /^(notzeke-aria--offline-[\w-]+\.web\.app|localhost|127\.0\.0\.1)$/.test(
    location.hostname,
  );

function checkStorage() {
  return new Promise<boolean>((resolve) => {
    const request = indexedDB.open("aria-capability-test", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("test");
    request.onerror = request.onblocked = () => resolve(false);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction("test", "readwrite");
        const store = tx.objectStore("test");
        store.put(1, "probe");
        const read = store.get("probe");
        store.delete("probe");
        tx.oncomplete = () => resolve(read.result === 1);
        tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      } finally {
        db.close();
      }
    };
  });
}

async function checkCache() {
  const sw = navigator.serviceWorker;
  if (!sw || !("caches" in window))
    return "Offline cache unavailable. Open online.";
  const registration = await sw.register("/offline-worker.js");
  await sw.ready;
  if (!sw.controller) {
    await new Promise<void>((resolve) => {
      sw.addEventListener("controllerchange", () => resolve(), { once: true });
    });
  }
  const channel = new MessageChannel();
  const result = new Promise<string>((resolve) => {
    channel.port1.onmessage = ({ data }) => {
      channel.port1.close();
      resolve(
        data.ready
          ? "Cached " +
              data.count +
              " files · " +
              data.version +
              (registration.waiting ? " · Update waiting" : "")
          : "Missing files. Open online.",
      );
    };
  });
  sw.controller?.postMessage("check", [channel.port2]);
  return result;
}

export function OfflineCheck() {
  const [cache, showCache] = useState("Checking public files…");
  const [storage, showStorage] = useState("Checking");
  const [online, network] = useState(navigator.onLine);
  const [loadedOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const change = () => network(navigator.onLine);
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
    let active = true;
    const timeout = window.setTimeout(() => {
      showCache((s) =>
        s.startsWith("Checking") ? "Cache unconfirmed. Reopen online." : s,
      );
      showStorage((s) => (s === "Checking" ? "Unconfirmed" : s));
    }, 12000);
    void checkCache()
      .then((result) => {
        if (active) showCache(result);
      })
      .catch(() => {
        if (active) showCache("Cache unavailable. Reopen online.");
      });
    void checkStorage()
      .then((ok) => {
        if (active) showStorage(ok ? "Available" : "Unavailable");
      })
      .catch(() => {
        if (active) showStorage("Unavailable");
      });
    return () => {
      active = false;
      clearTimeout(timeout);
      window.removeEventListener("online", change);
      window.removeEventListener("offline", change);
    };
  }, []);
  return (
    <details className="offline-check" open>
      <summary>Offline test · {online ? "Online" : "Offline"}</summary>
      <p role="status">{cache}</p>
      <p>
        Started {loadedOffline ? "offline" : "online"} · IndexedDB {storage} ·
        MIDI{" "}
        {typeof navigator.requestMIDIAccess === "function"
          ? "API detected"
          : "API unavailable"}
      </p>
      <p>
        Once cached, bookmark this page, close MIDIWeb fully, turn off Wi-Fi and
        cellular data, then reopen twice. Check a key and Listen. Try History →
        Export and Import with a test take. Keep your real history intact.
      </p>
    </details>
  );
}

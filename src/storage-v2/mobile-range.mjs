// Mobile range I/O shared with Penbook's V2 editor. It never calls readBinary.
// Older iOS Capacitor reads non-media URLs in one native allocation, even for
// Range requests. Probe a 3-byte hidden file, never the user's large archive.
import {checkStream} from './mobile-commit.mjs';
const MIB = 1024 * 1024;
// The host bridge cannot stream a response through requestUrl.
const nativeFetch=(...args)=>window.fetch(...args);
const probes = new WeakMap();
const nonce = () =>
    [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, "0")).join("");
const demand = (ok, msg) => {
    if (!ok) throw Error(msg);
};
export const mobileStamp = (s) => s && [s.type, s.size, s.ctime, s.mtime].join("/");
export function mobileStagingPath(path, suffix = "m4a") {
    return path
        .split("/")
        .slice(0, -1)
        .concat(".penbook-entry-" + nonce() + "." + suffix)
        .join("/");
}
function local(url) {
    const u = new URL(url),
        host = u.hostname;
    const localHost = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
    demand(
        localHost && ["app:", "capacitor:", "http:", "https:"].includes(u.protocol) && !u.username && !u.password,
        "The host did not provide a local mobile vault resource URL."
    );
    return u.href;
}
async function sample(adapter, path, size, start, length, fetcher) {
    const end = start + length - 1;
    const response = await fetcher(local(adapter.getResourcePath(path)), {
        headers: { Range: "bytes=" + start + "-" + end },
        cache: "no-store",
        redirect: "error",
        credentials: "omit",
    });
    const expected = "bytes " + start + "-" + end + "/" + size;
    const lengthHeader = response.headers.get("content-length");
    if (
        response.status !== 206 ||
        response.headers.get("content-range") !== expected ||
        (lengthHeader !== null && Number(lengthHeader) !== length) ||
        !response.body?.getReader
    ) {
        await response.body?.cancel().catch(() => {});
        throw Error("The mobile host did not honour a bounded file range.");
    }
    const reader = response.body.getReader(),
        out = new Uint8Array(length);
    let count = 0;
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            demand(value && count + value.byteLength <= length, "Oversized mobile range response");
            out.set(value, count);
            count += value.byteLength;
        }
        demand(count === length, "Truncated mobile range response");
    } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
    }
    return out;
}
async function iOSUsesMedia(adapter, path, fetcher) {
    let probe = probes.get(adapter);
    if (!probe) {
        const name = mobileStagingPath(path, "penbook");
        probe = (async () => {
            try {
                await adapter.writeBinary(name, Uint8Array.of(79, 86, 33).buffer);
                const got = await sample(adapter, name, 3, 1, 1, fetcher);
                if (got[0] !== 86) throw Error("Incorrect bytes in mobile range probe");
                return false;
            } catch {
                return true;
            } finally {
                if (await adapter.exists(name)) await adapter.remove(name);
            }
        })();
        probes.set(adapter, probe);
    }
    return probe;
}
const androidProbes=new WeakMap();
async function androidCanSeek(adapter,path,fetcher){
 let probe=androidProbes.get(adapter);
 if(!probe){
  probe=(async()=>{
   const name=mobileStagingPath(path,'penbook');
   try{
    await adapter.writeBinary(name,Uint8Array.of(113,79,22,41,56,82,97).buffer);
    const a=await sample(adapter,name,7,2,2,fetcher),b=await sample(adapter,name,7,5,2,fetcher);
    return a[0]===22&&a[1]===41&&b[0]===82&&b[1]===97;
   }catch{return false}
   finally{if(await adapter.exists(name))await adapter.remove(name)}
  })();
  androidProbes.set(adapter,probe);
 }
 return probe
}
async function androidStream(adapter,path,size,fetcher){
 const r=await fetcher(local(adapter.getResourcePath(path)),{cache:'no-store',redirect:'error',credentials:'omit'});
 const n=r.headers.get('content-length');
 if(r.status!==200||(n!==null&&Number(n)!==size)||!r.body?.getReader){
  await r.body?.cancel().catch(()=>{});throw Error('Android did not expose a local file stream.');
 }
 return r.body
}
export async function verifyAndroidAppend(adapter,path,size,stamp,ranges,fetcher=nativeFetch){
 await checkStream(await androidStream(adapter,path,size,fetcher),size,ranges);
 demand(mobileStamp(await adapter.stat(path))===stamp,'File changed during Android append verification');
}
// Android Capacitor through 7.x may report 206 without seeking its stream.
// Its normal local 200 response is a native file InputStream. Spill it to a
// private temporary on-disk chunk cache, never to a whole ArrayBuffer.
async function spoolAndroid(adapter, path, st, fetcher) {
    demand(typeof adapter.rmdir === "function", "The Android adapter cannot clean up a temporary read cache.");
    const folder = mobileStagingPath(path, "parts"),
        stamp = mobileStamp(st);
    const size = st.size;
    let created = false,
        reader,
        closed = false;
    try {
        await adapter.mkdir(folder);
        created = true;
        reader = (await androidStream(adapter,path,size,fetcher)).getReader();
        let block = new Uint8Array(MIB),
            used = 0,
            total = 0,
            index = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            demand(
                value && value.byteLength <= 8 * MIB && total + value.byteLength <= size,
                "Unexpected or unbounded Android stream"
            );
            for (let pos = 0; pos < value.length; ) {
                const count = Math.min(MIB - used, value.length - pos);
                block.set(value.subarray(pos, pos + count), used);
                used += count;
                pos += count;
                total += count;
                if (used === MIB) {
                    await adapter.writeBinary(folder + "/" + index++, block.buffer);
                    block = new Uint8Array(MIB);
                    used = 0;
                }
            }
        }
        if (used) await adapter.writeBinary(folder + "/" + index, block.buffer.slice(0, used));
        demand(
            total === size && mobileStamp(await adapter.stat(path)) === stamp,
            "Original file changed while reading"
        );
        let cacheIdx = -1,
            cache;
        return {
            androidSequential:true,
            size,
            stamp,
            async assertCurrent() {
                demand(
                    !closed && mobileStamp(await adapter.stat(path)) === stamp,
                    "Original file changed while reading"
                );
            },
            async read(at, n) {
                demand(
                    !closed &&
                        Number.isSafeInteger(at) &&
                        Number.isSafeInteger(n) &&
                        at >= 0 &&
                        n >= 0 &&
                        n <= 32 * MIB &&
                        at <= size &&
                        n <= size - at,
                    "Invalid mobile range"
                );
                const result = new Uint8Array(n);
                for (let i = 0; i < n; ) {
                    const pos = at + i,
                        idx = Math.floor(pos / MIB);
                    if (idx !== cacheIdx) {
                        const file = folder + "/" + idx,
                            s = await adapter.stat(file);
                        const expected = Math.min(MIB, size - idx * MIB);
                        demand(s?.size === expected, "Invalid Android chunk cache length");
                        cache = new Uint8Array(await adapter.readBinary(file));
                        demand(cache.length === expected, "Invalid Android chunk byte length");
                        cacheIdx = idx;
                    }
                    const offset = pos - idx * MIB,
                        c = Math.min(n - i, cache.length - offset);
                    result.set(cache.subarray(offset, offset + c), i);
                    i += c;
                }
                return result;
            },
            async close() {
                if (closed) return;
                closed = true;
                cache = undefined;
                await adapter.rmdir(folder, true);
            },
        };
    } catch (e) {
        if (created) await adapter.rmdir(folder, true);
        throw e;
    } finally {
        if (reader) {
            await reader.cancel().catch(() => {});
            reader.releaseLock();
        }
    }
}

export async function needsAndroidSequential(adapter,path,{android=false,fetcher=nativeFetch}={}){
 return android&&!(await androidCanSeek(adapter,path,fetcher))
}
export async function openMobileRange(
    adapter,
    path,
    { iOS = false, android = false, fetcher = nativeFetch, media = false } = {}
) {
    demand(
        typeof adapter.getResourcePath === "function" && typeof fetcher === "function",
        "The mobile host has no range-readable vault resource API."
    );
    const st = await adapter.stat(path),
        stamp = mobileStamp(st);
    demand(st?.type === "file" && Number.isSafeInteger(st.size) && st.size >= 0, "Missing or invalid mobile file");
    if (st.size>0 && await needsAndroidSequential(adapter,path,{android,fetcher})) return spoolAndroid(adapter, path, st, fetcher);
    const size = st.size;
    let view = path,
        temporary,
        closed = false;
    try {
        if (size && iOS && !media && !/\.m4a$/i.test(path) && (await iOSUsesMedia(adapter, path, fetcher))) {
            demand(
                typeof adapter.copy === "function",
                "This iOS host cannot make a native range-readable file snapshot."
            );
            temporary = mobileStagingPath(path);
            await adapter.copy(path, temporary);
            view = temporary;
            demand(
                (await adapter.stat(view))?.size === size && mobileStamp(await adapter.stat(path)) === stamp,
                "File changed while making the iOS reading snapshot"
            );
        }
        let cacheBase = -1,
            cache;
        async function direct(base, n) {
            try {
                return await sample(adapter, view, size, base, n, fetcher);
            } catch (e) {
                throw Error(
                    "Bounded mobile file reads are unavailable; the original was not overwritten. " +
                        String(e?.message ?? e)
                );
            }
        }
        // Probe through a bounded range. On iOS nonmedia this is only attempted
        // after the tiny capability probe succeeded; legacy iOS uses the media path.
        if (size) cache = await direct((cacheBase = 0), Math.min(size, MIB));
        const api = {
            size,
            stamp,
            async assertCurrent() {
                demand(
                    !closed && mobileStamp(await adapter.stat(path)) === stamp,
                    "Original file changed while reading"
                );
            },
            async read(at, n) {
                demand(
                    !closed &&
                        Number.isSafeInteger(at) &&
                        Number.isSafeInteger(n) &&
                        at >= 0 &&
                        n >= 0 &&
                        n <= 32 * MIB &&
                        at <= size &&
                        n <= size - at,
                    "Invalid mobile range"
                );
                const result = new Uint8Array(n);
                for (let i = 0; i < n; ) {
                    const pos = at + i,
                        base = Math.floor(pos / MIB) * MIB;
                    if (base !== cacheBase) {
                        cache = await direct(base, Math.min(size - base, MIB));
                        cacheBase = base;
                    }
                    const offset = pos - base,
                        c = Math.min(n - i, cache.length - offset);
                    result.set(cache.subarray(offset, offset + c), i);
                    i += c;
                }
                return result;
            },
            async close() {
                if (closed) return;
                closed = true;
                cache = undefined;
                if (temporary && (await adapter.exists(temporary))) await adapter.remove(temporary);
            },
        };
        return api;
    } catch (e) {
        if (temporary && (await adapter.exists(temporary))) await adapter.remove(temporary);
        throw e;
    }
}

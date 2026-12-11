## Android temporary file validation

- Fix two failure paths behind the temporary chunk error: file cleanup no longer deletes blocks while an earlier read is still in flight, and the primary chunk reader checks the actual bounded stream rather than trusting file metadata alone.
- Every block must match both its expected byte length and its original SHA-256. An invalid or missing read cache can be rebuilt once, only against the same original bytes. Temporary save data that cannot verify is rejected; the notebook and V2 format are not changed by cache repair.
- Verified with native Mac file and ZIP64 tests. No Android device or simulator was used.

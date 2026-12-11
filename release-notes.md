## Android V2 opening and saving

- Newer Android hosts must pass an exact small-file seek check before Penbook trusts native range responses. Older hosts keep one disk-backed snapshot. Ordinary saves never create two more full archive snapshots: they check the previous committed directory and new bytes with one bounded read-through, then append the new footer only after validation.
- ZIP writes are batched, the previous complete generation remains readable after a partial write, and an autosave error leaves changes pending in the editor. Android also limits background PDF raster work and keeps the nearby page surfaces mounted.
- Older Android still needs enough local storage for the initial snapshot and a reliable local stream. The notebook format has not changed.
- Built and checked locally on Mac. The native disk tests cover stream verification, corruption rejection and interrupted footer recovery; no mobile simulation or physical-phone test was performed.

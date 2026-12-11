"""Make an actual PDF, not a padded ZIP: each page paints a distinct 8-bit image.
Sparse image bodies allow the source on disk to be small; the STORE ZIP is real/full size.
"""
import sys, os
name,pages,rows=sys.argv[1],int(sys.argv[2]),int(sys.argv[3])
w,h=1024,rows
xref_stream='--xref-stream' in sys.argv[4:]
with open(name,'xb') as f:
    a=lambda s:f.write(s.encode('ascii'))
    groupbase=4+3*pages; groups=(pages+15)//16
    refs=[0]*(groupbase+groups)
    def obj(i,s):
        refs[i]=f.tell();a(f'{i} 0 obj\n{s}\nendobj\n')
    a('%PDF-1.7\n');obj(1,'<</Type/Catalog/Pages 2 0 R>>')
    obj(2,'<</Type/Pages/Count '+str(pages)+'/Kids ['+' '.join(f'{groupbase+g} 0 R' for g in range(groups))+']>>')
    obj(3,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>')
    for g in range(groups):
        ids=range(g*16,min(pages,(g+1)*16))
        obj(groupbase+g,'<</Type/Pages/Parent 2 0 R/Count '+str(len(ids))+'/Kids ['+' '.join(f'{4+3*i} 0 R' for i in ids)+']>>')
    for i in range(pages):
        p=4+3*i; label=f'PENBOOK-PAGE-{i+1:04d}'
        obj(p,f'<</Type/Page/Parent {groupbase+i//16} 0 R/MediaBox [0 0 400 500]/Resources <</Font <</F1 3 0 R>> /XObject <</Im {p+1} 0 R>>>> /Contents {p+2} 0 R>>')
        refs[p+1]=f.tell();a(f'{p+1} 0 obj\n<</Type/XObject/Subtype/Image/Width {w}/Height {h}/ColorSpace/DeviceGray/BitsPerComponent 8/Length {w*h}>>\nstream\n')
        # Dark body plus bands; deterministic unique pattern on every page.
        f.write(bytes((j+i)%256 for j in range(w)))
        if i==pages-1 and h>=64:
            # Distinct final-page pixels prove that tail rendering does not reuse another page.
            band=32;before=(h-2-band)//2
            f.seek(w*before,1);f.write(b'\xef'*(w*band));f.seek(w*(h-2-before-band),1)
        else:
            f.seek(w*(h-2),1)
        f.write(bytes((255-j-i)%256 for j in range(w)))
        a('\nendstream\nendobj\n')
        c=f'q 390 0 0 455 5 10 cm /Im Do Q\nBT /F1 17 Tf 10 478 Td ({label}) Tj ET'
        obj(p+2,f'<</Length {len(c)}>>\nstream\n{c}\nendstream')
    off=f.tell()
    if xref_stream:
        index=len(refs)
        all_offsets=refs+[off]
        chunk=b''.join(bytes([int(i!=0)])+r.to_bytes(6,'big')+(0 if i else 65535).to_bytes(2,'big') for i,r in enumerate(all_offsets))
        a(f'{index} 0 obj\n<</Type/XRef/Size {len(all_offsets)}/Root 1 0 R/W[1 6 2]/Length {len(chunk)}>>\nstream\n')
        f.write(chunk)
        a(f'\nendstream\nendobj\nstartxref\n{off}\n%%EOF\n')
    else:
        a(f'xref\n0 {len(refs)}\n0000000000 65535 f \n')
        for r in refs[1:]:a(f'{r:010d} 00000 n \n')
        a(f'trailer\n<</Size {len(refs)}/Root 1 0 R>>\nstartxref\n{off}\n%%EOF\n')

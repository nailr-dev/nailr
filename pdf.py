# Usage: pdf.py in.pdf outdir  -> page-N.png and page-N.txt
import sys, pypdfium2 as pdfium
doc = pdfium.PdfDocument(sys.argv[1])
for n, page in enumerate(doc, 1):
    page.render(scale=2).to_pil().save(f"{sys.argv[2]}/page-{n}.png")
    # One line per text run: x y w h (fractions of the page, from the top) then the text.
    left, bottom, right, top = page.get_bbox()
    w, h, text, rows = right - left, top - bottom, page.get_textpage(), []
    for i in range(text.count_rects()):
        l, b, r, t = text.get_rect(i)
        s = " ".join(text.get_text_bounded(l, b, r, t).split())
        if s:
            rows.append(f"{(l-left)/w}\t{(top-t)/h}\t{(r-l)/w}\t{(t-b)/h}\t{s}")
    open(f"{sys.argv[2]}/page-{n}.txt", "w").write("\n".join(rows))

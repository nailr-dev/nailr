# Usage: pdf.py in.pdf outdir  -> page-N.png and page-N.txt
import sys, pypdfium2 as pdfium
doc = pdfium.PdfDocument(sys.argv[1])
for n, page in enumerate(doc, 1):
    page.render(scale=2).to_pil().save(f"{sys.argv[2]}/page-{n}.png")
    left, bottom, right, top = page.get_bbox()
    w, h, text = right - left, top - bottom, page.get_textpage()
    # Build lines letter by letter. (The ready-made rectangles can be one per letter, which made a pin report "r" or ".".)
    lines, cur = [], None
    for i in range(text.count_chars()):
        ch = text.get_text_range(i, 1)
        if ch in ("\n", "\r", ""):
            cur = None
            continue
        l, b, r, t = text.get_charbox(i)
        if cur and not ch.isspace():
            height = cur[3] - cur[1]
            same_line = min(t, cur[3]) - max(b, cur[1]) > 0.3 * min(t - b, height) if t > b else True
            if not same_line or l - cur[2] > 2.5 * height or l < cur[0] - height:
                cur = None
        if cur is None:
            if ch.isspace():
                continue
            cur = [l, b, r, t, ""]
            lines.append(cur)
        if not ch.isspace():
            cur[0], cur[1], cur[2], cur[3] = min(l, cur[0]), min(b, cur[1]), max(r, cur[2]), max(t, cur[3])
        cur[4] += ch
    rows = []
    for l, b, r, t, s in lines:
        s = " ".join(s.split())
        if s and r > l and t > b:
            # One line per run: x y w h (fractions of the page, from the top) then the text.
            rows.append(f"{(l-left)/w}\t{(top-t)/h}\t{(r-l)/w}\t{(t-b)/h}\t{s}")
    open(f"{sys.argv[2]}/page-{n}.txt", "w").write("\n".join(rows))

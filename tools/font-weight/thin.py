# Makes the site's Rushford Clean lighter than the one weight it comes in (UV, 17 Dec:
# "use a lower weight for custom font"; the licence allows a changed copy). The original,
# rushford-clean-regular.otf beside this script, is never changed or published.
#
# Every letter is pulled in by PULL font units all round (of 1000), then stretched back to
# its height, so only its strokes thin; its advance loses 2 PULL, so the gaps between
# letters stay as they were. A mark with no width of its own keeps its place.
#
#   python tools/font-weight/thin.py          writes src/resources/fonts/rushford-clean.otf, .woff, .woff2
#
# Needs: pip install fonttools skia-pathops brotli
import os
import pathops
from fontTools.ttLib import TTFont
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.transformPen import TransformPen

PULL = 20	# UV chose C, 17 Dec: strokes about a quarter thinner. 0 is the original
CAP = 700.0	# the capitals' height, in font units
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'src', 'resources', 'fonts', 'rushford-clean')


def thinned(path, d):
	# The outline less a band 2d wide round its edge. Skia fails now and then on one
	# letter at one width: a hair's difference in the band gets it through
	for k in (1, 1.003, 0.997, 1.01):
		band = pathops.Path()
		band.addPath(path)
		band.stroke(2 * d * k, pathops.LineCap.BUTT_CAP, pathops.LineJoin.MITER_JOIN, 4)
		band.convertConicsToQuads()
		try:
			band.simplify(fix_winding=True)
			return pathops.op(path, band, pathops.PathOp.DIFFERENCE, fix_winding=True)
		except pathops.PathOpsError:
			pass
	raise SystemExit('[font-weight] could not thin a letter at ' + str(d))


def main():
	font = TTFont(os.path.join(HERE, 'rushford-clean-regular.otf'))
	cff = font['CFF '].cff
	top = cff.topDictIndex[0]
	glyphs = font.getGlyphSet()
	hmtx = font['hmtx']
	for name in font.getGlyphOrder():
		path = pathops.Path()
		glyphs[name].draw(pathops.PathPen(path, glyphSet=glyphs))
		if not len(list(path.segments)):
			continue
		path.simplify(fix_winding=True)
		path = thinned(path, PULL)
		tight = hmtx[name][0] > 4 * PULL
		advance = hmtx[name][0] - (2 * PULL if tight else 0)
		hmtx[name] = (advance, hmtx[name][1])
		# A CFF letter keeps its width less the font's nominal width
		pen = T2CharStringPen(advance - top.Private.nominalWidthX, None)
		k = CAP / (CAP - 2 * PULL)
		path.draw(TransformPen(pen, (1, 0, 0, k, -PULL if tight else 0, -PULL * k)))
		top.CharStrings[name] = pen.getCharString(private=top.Private, globalSubrs=cff.GlobalSubrs)
	font.save(OUT + '.otf')
	for flavor in ('woff', 'woff2'):
		font.flavor = flavor
		font.save(OUT + '.' + flavor)
	print('[font-weight] wrote rushford-clean.otf, .woff and .woff2, pulled in ' + str(PULL))


main()

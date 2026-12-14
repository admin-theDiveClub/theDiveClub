"""Minimal Maya ASCII (.ma) parser: nodes, setAttr values, connections.
Enough for meshes, transforms, shading groups and simple poly history."""
import re

def tokenize(text):
	"""Yield statements as token lists. Strings keep their quotes off;
	a token is ('s', value) for strings, ('w', value) for bare words."""
	toks, stmt, i, n = [], [], 0, len(text)
	while i < n:
		c = text[i]
		if c == '/' and text.startswith('//', i):
			j = text.find('\n', i); i = n if j < 0 else j; continue
		if c in ' \t\r\n':
			i += 1; continue
		if c == ';':
			if stmt: yield stmt
			stmt = []; i += 1; continue
		if c == '"':
			j = i + 1; buf = []
			while j < n and text[j] != '"':
				if text[j] == '\\' and j + 1 < n:
					buf.append(text[j + 1]); j += 2
				else:
					buf.append(text[j]); j += 1
			stmt.append(('s', ''.join(buf))); i = j + 1; continue
		j = i
		while j < n and text[j] not in ' \t\r\n;"':
			j += 1
		stmt.append(('w', text[i:j])); i = j
	if stmt: yield stmt


class Node:
	def __init__(self, ntype, name, parent):
		self.type, self.name, self.parent = ntype, name, parent
		self.attrs = []          # list of (attr, flags dict, value tokens)
		self.path = None

	def get(self, attr):
		out = None
		for a, f, v in self.attrs:
			if a == attr: out = (f, v)
		return out

	def nums(self, attr, default=None):
		g = self.get(attr)
		if not g: return default
		vals = [float(t[1]) for t in g[1] if t[0] == 'w' and _isnum(t[1])]
		return vals or default

	def flag(self, attr):
		g = self.get(attr)
		if not g: return None
		for t in g[1]:
			if t[0] == 'w': return t[1]
		return None


def _isnum(s):
	try: float(s); return True
	except ValueError: return False


def parse(path):
	text = open(path, encoding='latin-1').read()
	nodes, order, conns = {}, [], []
	cur = None
	for st in tokenize(text):
		cmd = st[0][1]
		if cmd == 'createNode':
			ntype = st[1][1]; name = parent = None
			k = 2
			while k < len(st):
				if st[k][1] == '-n': name = st[k + 1][1]; k += 2
				elif st[k][1] == '-p': parent = st[k + 1][1]; k += 2
				else: k += 1
			cur = Node(ntype, name, parent)
			order.append(cur)
		elif cmd == 'select':
			k = 1; nm = None
			while k < len(st):
				if st[k][1] in ('-ne', '-r', '-add'): k += 1; continue
				if st[k][0] == 's' or not st[k][1].startswith('-'):
					nm = st[k][1]; break
				k += 1
			cur = None
			if nm:
				for nd in order:
					if nd.name == nm.lstrip(':'): cur = nd
		elif cmd == 'setAttr' and cur is not None:
			flags, k = {}, 1
			while k < len(st) and st[k][0] == 'w' and st[k][1].startswith('-') and not _isnum(st[k][1]):
				fl = st[k][1]
				if fl in ('-s', '-type', '-ch', '-l', '-k', '-av', '-cb', '-c', '-a'):
					flags[fl] = st[k + 1][1] if k + 1 < len(st) else None; k += 2
				else:
					flags[fl] = True; k += 1
			if k >= len(st): continue
			attr = st[k][1]; vals = st[k + 1:]
			# '-type' may also follow the attr name
			if len(vals) >= 2 and vals[0] == ('w', '-type'):
				flags['-type'] = vals[1][1]; vals = vals[2:]
			cur.attrs.append((attr, flags, vals))
		elif cmd == 'connectAttr':
			args = [t[1] for t in st[1:] if t[0] == 's']
			if len(args) >= 2: conns.append((args[0], args[1]))
	# DAG paths
	byname = {}
	for nd in order:
		byname.setdefault(nd.name, []).append(nd)
	def resolve(p):
		if p is None: return None
		short = p.split('|')[-1]
		cands = byname.get(short, [])
		if len(cands) == 1: return cands[0]
		for c in cands:
			if fullpath(c).endswith(p if p.startswith('|') else '|' + p): return c
		return cands[0] if cands else None
	def fullpath(nd):
		if nd.path: return nd.path
		par = resolve(nd.parent)
		nd.path = (fullpath(par) if par else '') + '|' + nd.name
		nd.parent_node = par
		return nd.path
	for nd in order:
		nd.parent_node = None
	for nd in order:
		fullpath(nd)
	return order, conns, resolve


def range_items(attr):
	"""'.vt[0:23]' -> (base, start, end)."""
	m = re.match(r'(.*)\[(\d+)(?::(\d+))?\]$', attr)
	if not m: return attr, None, None
	a = int(m.group(2)); b = int(m.group(3)) if m.group(3) else a
	return m.group(1), a, b


def mesh_data(node):
	"""Return verts (list of 3), edges (list of (a,b)), faces (list of vert loops)
	or None if the mesh stores no geometry (procedural history)."""
	vt, pt, ed, faces = {}, {}, {}, []
	for attr, flags, vals in node.attrs:
		base, a, b = range_items(attr)
		nums = [float(t[1]) for t in vals if t[0] == 'w' and _isnum(t[1])]
		if base == '.vt' and a is not None:
			for i in range(a, b + 1):
				j = (i - a) * 3; vt[i] = nums[j:j + 3]
		elif base == '.pt' and a is not None:
			for i in range(a, b + 1):
				j = (i - a) * 3; pt[i] = nums[j:j + 3]
		elif base == '.ed' and a is not None:
			for i in range(a, b + 1):
				j = (i - a) * 3; ed[i] = (int(nums[j]), int(nums[j + 1]))
		elif base == '.fc' and a is not None:
			toks = [t[1] for t in vals]
			k = 0
			while k < len(toks):
				if toks[k] == 'f':
					cnt = int(toks[k + 1]); faces.append(('f', [int(x) for x in toks[k + 2:k + 2 + cnt]])); k += 2 + cnt
				elif toks[k] == 'h':
					cnt = int(toks[k + 1]); faces.append(('h', [int(x) for x in toks[k + 2:k + 2 + cnt]])); k += 2 + cnt
				elif toks[k] == 'mu':
					cnt = int(toks[k + 2]); k += 3 + cnt
				elif toks[k] == 'mc':
					cnt = int(toks[k + 2]); k += 3 + cnt
				elif toks[k] == 'fc':
					cnt = int(toks[k + 1]); k += 2 + cnt
				else:
					k += 1
	if not vt: return None, pt
	nv = max(vt) + 1
	verts = [list(vt.get(i, [0, 0, 0])) for i in range(nv)]
	for i, d in pt.items():
		if i < nv:
			verts[i] = [verts[i][0] + d[0], verts[i][1] + d[1], verts[i][2] + d[2]]
	loops = []
	for kind, edges in faces:
		vl = []
		for e in edges:
			if e >= 0: vl.append(ed[e][0])
			else: vl.append(ed[-e - 1][1])
		if kind == 'f': loops.append(vl)
		# holes ignored (rare in this scene)
	return (verts, [ed[i] for i in sorted(ed)], loops), pt

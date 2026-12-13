"""Slice Eight private kitchen board, V14.4 (smooth + scrolling).

Requires AWS CLI authentication; read-only by default. The data layer (kitchen.py) and the safety
rules for status updates are unchanged: writes need --enable-writes, a confirmation dialog and
kitchen.advance()'s conditional update, so a concurrent status change is never overwritten.

V14.4 changes (display only): the board no longer rebuilds itself on every refresh (no flicker),
every area scrolls with the mouse wheel / scrollbars / keyboard, Shift+wheel scrolls sideways, and
the order-details window is resizable and scrollable.
"""
import argparse, datetime as dt, time, tkinter as tk, tkinter.font as tkfont
from tkinter import ttk, messagebox
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal, InvalidOperation
import kitchen as k

TZ = dt.timezone(dt.timedelta(hours=8))
LABELS = {'RECEIVED': 'Received', 'BAKING': 'Baking', 'QUALITY_CHECK': 'Quality check', 'READY': 'Ready', 'INVALID': 'Invalid status'}
ACTIONS = {'RECEIVED': 'Start baking', 'BAKING': 'To quality check', 'QUALITY_CHECK': 'Mark as ready'}
ACCENT = {'RECEIVED': '#2F6FDE', 'BAKING': '#E58A00', 'QUALITY_CHECK': '#7B4FD0', 'READY': '#2E9B57', 'INVALID': '#D14343'}
GOLD, TOMATO, LANE_MIN = '#FFD27A', '#E8412C', 290
THEMES = {
    'light': dict(bg='#FBF6EE', surface='#FFFFFF', lane='#F1EADD', ink='#2B1A1F', muted='#7A6A66', border='#E3D8C6', wine='#78152C', chip='#EFE6D6',
                  ok=('#DDF1E3', '#1F6B3A'), warn=('#FFEFC9', '#8A5A00'), late=('#FBDADA', '#A52A2A'), idle=('#ECE6DA', '#6B5D58')),
    'dark': dict(bg='#17100F', surface='#2A1F1E', lane='#201817', ink='#F6ECDD', muted='#B9A99F', border='#3C2E2C', wine='#5E1024', chip='#332624',
                 ok=('#1F4A31', '#9BE3B5'), warn=('#59420F', '#FFD98A'), late=('#6B2222', '#FFB4B4'), idle=('#3A2E2C', '#CBBBB0')),
}

def money(o):
    try: return Decimal(str(o.get('total', 0)))
    except (InvalidOperation, ValueError): return Decimal(0)
def amount(n): return f'NT${n:,.0f}'
def stage(o): return o.get('status') if o.get('status') in k.STAGES else 'INVALID'
def today_orders(orders, now=None):
    now = now or dt.datetime.now(TZ)
    return [o for o in orders if k.timestamp(o) != float('-inf') and dt.datetime.fromtimestamp(k.timestamp(o), TZ).date() == now.date()]
def age_minutes(o):
    t = k.timestamp(o)
    return None if t == float('-inf') else max(0, int((dt.datetime.now(TZ).timestamp() - t) / 60))
def elapsed(o):
    m = age_minutes(o)
    if m is None: return 'Unknown age'
    return f'{m // 60}h {m % 60:02d}m since order' if m >= 60 else f'{m} min since order'
def short_id(o, n=18):
    s = str(o.get('orderId', '?')); return s if len(s) <= n else s[:n - 1] + '…'
def setcfg(w, **kw):
    """Configure a widget only if something actually changed (avoids needless redraws/flicker)."""
    try:
        if any(str(w.cget(a)) != str(v) for a, v in kw.items()): w.config(**kw)
    except tk.TclError: pass

# ---------------------------------------------------------------- scrolling ----
AREAS = {}
class ScrollArea(tk.Frame):
    """A frame with vertical and/or horizontal scrolling; scrollbars appear only when needed."""
    def __init__(self, parent, bg, hscroll=True, vscroll=True, minwidth=0, fill_height=False):
        super().__init__(parent, bg=bg)
        self.minwidth, self.fill_height, self.allow_h, self.allow_v = minwidth, fill_height, hscroll, vscroll
        self.cv = tk.Canvas(self, bg=bg, highlightthickness=0, yscrollincrement=30, xscrollincrement=30)
        self.vb = ttk.Scrollbar(self, orient='vertical', command=self.cv.yview); self.hb = ttk.Scrollbar(self, orient='horizontal', command=self.cv.xview)
        self.cv.configure(yscrollcommand=self.vb.set, xscrollcommand=self.hb.set)
        self.columnconfigure(0, weight=1); self.rowconfigure(0, weight=1); self.cv.grid(row=0, column=0, sticky='nsew')
        self.inner = tk.Frame(self.cv, bg=bg); self.win = self.cv.create_window((0, 0), window=self.inner, anchor='nw')
        self.inner.bind('<Configure>', self.fit); self.cv.bind('<Configure>', self.fit); AREAS[str(self)] = self
    def destroy(self): AREAS.pop(str(self), None); super().destroy()
    def fit(self, _=None):
        cw, ch = self.cv.winfo_width(), self.cv.winfo_height()
        if cw <= 1 or ch <= 1: return
        w = max(cw, self.minwidth, self.inner.winfo_reqwidth() if self.allow_h and not self.minwidth else 0)
        h = ch if self.fill_height else max(self.inner.winfo_reqheight(), ch)
        self.cv.itemconfigure(self.win, width=w, **({'height': h} if self.fill_height else {})); self.cv.configure(scrollregion=(0, 0, w, h))
        need_v, need_h = self.allow_v and h > ch + 1, self.allow_h and w > cw + 1
        if need_v != bool(self.vb.winfo_ismapped()): self.vb.grid(row=0, column=1, sticky='ns') if need_v else self.vb.grid_remove()
        if need_h != bool(self.hb.winfo_ismapped()): self.hb.grid(row=1, column=0, sticky='ew') if need_h else self.hb.grid_remove()
    def set_minwidth(self, n):
        if n != self.minwidth: self.minwidth = n; self.fit()
    def scroll(self, delta, horizontal=False, pages=0):
        lo, hi = self.cv.xview() if horizontal else self.cv.yview()
        if lo <= 0 and hi >= 1: return False
        view = self.cv.xview_scroll if horizontal else self.cv.yview_scroll
        if pages: view(pages, 'pages')
        else: view(int(-delta / 120 * 3) or (-3 if delta > 0 else 3), 'units')
        return True
    def to(self, frac): self.cv.yview_moveto(frac)

def wheel(root, e):
    d = e.delta if e.num not in (4, 5) else (120 if e.num == 4 else -120)
    if not d: return
    try: w = root.winfo_containing(e.x_root, e.y_root)
    except (KeyError, tk.TclError): return
    horizontal = bool(e.state & 0x1)
    while w is not None:
        a = AREAS.get(str(w))
        if a is not None and a.scroll(d, horizontal): return 'break'
        w = getattr(w, 'master', None)

# ---------------------------------------------------------------- the board ----
class Board:
    def __init__(self, root, writes, demo, dark=False):
        self.root, self.writes, self.demo = root, writes and not demo, demo
        self.orders, self.seen, self.reading, self.writing, self.fresh, self.closed = [], None, False, False, False, False
        self.new_until, self.last_ok, self.theme = {}, None, 'dark' if dark else 'light'
        self.pool = ThreadPoolExecutor(max_workers=1); self.sigs, self.ages, self.actions, self.tickn = {}, {}, {}, 0
        fams = set(tkfont.families(root)); self.family = next((f for f in ('Segoe UI', 'SF Pro Text', 'Helvetica Neue', 'DejaVu Sans', 'Arial') if f in fams), 'TkDefaultFont')
        self.search, self.filter = tk.StringVar(), tk.StringVar(value='ALL')
        self.sound, self.note, self.status_level = tk.BooleanVar(value=True), tk.StringVar(value='Connecting…'), 'warn'
        root.title('Slice Eight | Professional Kitchen V14.4'); root.geometry('1440x860'); root.minsize(940, 520)
        root.bind('<F11>', lambda e: self.fullscreen()); root.bind('<Escape>', lambda e: root.attributes('-fullscreen', False))
        for ev in ('<MouseWheel>', '<Button-4>', '<Button-5>'): root.bind_all(ev, lambda e: wheel(root, e))
        root.protocol('WM_DELETE_WINDOW', self.close)
        self.search.trace_add('write', lambda *_: self.render()); self.filter.trace_add('write', lambda *_: self.render())
        self.build(); self.refresh(); self.clock_tick(); root.after(10000, self.tick)

    @property
    def T(self): return THEMES[self.theme]
    def f(self, size, weight='normal'): return (self.family, size, weight)
    def button(self, parent, text, cmd, primary=False, state='normal'):
        T = self.T; b = tk.Button(parent, text=text, command=cmd, font=self.f(10, 'bold'), relief='flat', bd=0, padx=14, pady=7, activebackground=GOLD, activeforeground='#2B1A1F',
                                  highlightthickness=0 if primary else 1, highlightbackground=T['border'], disabledforeground=T['muted']); b._primary = primary; self.paint_button(b, state == 'normal'); return b
    def paint_button(self, b, enabled):
        T = self.T; b.configure(state='normal' if enabled else 'disabled', cursor='hand2' if enabled else 'arrow',
                                bg=(T['wine'] if b._primary else T['surface']) if enabled else T['chip'], fg=('white' if b._primary else T['ink']) if enabled else T['muted'])
    def pill(self, parent, text, bg, fg, size=9): return tk.Label(parent, text=text, bg=bg, fg=fg, font=self.f(size, 'bold'), padx=9, pady=2)

    # ---------- layout ----------
    def build(self):
        T, r = self.T, self.root
        for w in r.winfo_children(): w.destroy()
        self.sigs, self.ages, self.actions = {}, {}, {}; r.configure(bg=T['bg'])
        st = ttk.Style(r)
        try: st.theme_use('clam')
        except tk.TclError: pass
        st.configure('Vertical.TScrollbar', background=T['border'], troughcolor=T['lane'], bordercolor=T['lane'], arrowcolor=T['muted'], relief='flat', arrowsize=14)
        st.configure('Horizontal.TScrollbar', background=T['border'], troughcolor=T['bg'], bordercolor=T['bg'], arrowcolor=T['muted'], relief='flat', arrowsize=14)
        hdr = tk.Frame(r, bg=T['wine']); hdr.pack(fill='x'); inner = tk.Frame(hdr, bg=T['wine'], padx=24, pady=12); inner.pack(fill='x')
        logo = tk.Canvas(inner, width=50, height=50, bg=T['wine'], highlightthickness=0)
        logo.create_oval(4, 4, 46, 46, fill=TOMATO, outline=GOLD, width=3); logo.create_text(25, 25, text='08', fill=GOLD, font=self.f(15, 'bold')); logo.pack(side='left')
        titles = tk.Frame(inner, bg=T['wine']); titles.pack(side='left', padx=14)
        tk.Label(titles, text='SLICE EIGHT', font=self.f(21, 'bold'), fg='white', bg=T['wine']).pack(anchor='w')
        tk.Label(titles, text='Kitchen control center · newest orders first', font=self.f(10), fg=GOLD, bg=T['wine']).pack(anchor='w')
        right = tk.Frame(inner, bg=T['wine']); right.pack(side='right')
        ct, cb, cf = (('OFFLINE DEMO · SAMPLE DATA', GOLD, '#4A2A00') if self.demo else ('STATUS UPDATES ENABLED', '#2E9B57', 'white') if self.writes else ('READ ONLY', '#3A4A6B', 'white'))
        self.pill(right, ct, cb, cf).pack(anchor='e')
        self.clock = tk.Label(right, font=self.f(13, 'bold'), fg='white', bg=T['wine']); self.clock.pack(anchor='e', pady=(6, 0))
        self.updated = tk.Label(right, font=self.f(9), fg=GOLD, bg=T['wine']); self.updated.pack(anchor='e')
        tk.Frame(r, bg=GOLD, height=3).pack(fill='x')
        kp = tk.Frame(r, bg=T['bg'], padx=16, pady=12); kp.pack(fill='x'); self.kpi = {}
        for i, (key, label, color) in enumerate([('all', 'All orders', '#78152C'), ('today', 'Today', '#2F6FDE'), ('active', 'In the kitchen', '#E58A00'), ('ready', 'Ready', '#2E9B57'), ('value', "Today's demo value", '#7B4FD0')]):
            kp.columnconfigure(i, weight=1, uniform='kpi')
            c = tk.Frame(kp, bg=T['surface'], highlightthickness=1, highlightbackground=T['border']); c.grid(row=0, column=i, sticky='nsew', padx=6)
            tk.Frame(c, bg=color, width=6).pack(side='left', fill='y'); b = tk.Frame(c, bg=T['surface'], padx=14, pady=8); b.pack(side='left', fill='both', expand=True)
            tk.Label(b, text=label.upper(), font=self.f(8, 'bold'), fg=T['muted'], bg=T['surface']).pack(anchor='w')
            self.kpi[key] = tk.Label(b, text='–', font=self.f(20, 'bold'), fg=T['ink'], bg=T['surface']); self.kpi[key].pack(anchor='w')
        tb = tk.Frame(r, bg=T['bg'], padx=16); tb.pack(fill='x', pady=(0, 8))
        for text, cmd, prim in [('Refresh', self.refresh, True), ('Full screen (F11)', self.fullscreen, False), ('☾ Dark' if self.theme == 'light' else '☀ Light', self.toggle_theme, False)]:
            self.button(tb, text, cmd, primary=prim).pack(side='right', padx=4)
        tk.Checkbutton(tb, text='New order sound', variable=self.sound, bg=T['bg'], fg=T['ink'], activebackground=T['bg'], activeforeground=T['ink'], selectcolor=T['surface'], font=self.f(10)).pack(side='right', padx=8)
        box = tk.Frame(tb, bg=T['surface'], highlightthickness=1, highlightbackground=T['border']); box.pack(side='left')
        tk.Label(box, text='🔍', bg=T['surface'], fg=T['muted'], font=self.f(11)).pack(side='left', padx=(10, 0))
        tk.Entry(box, textvariable=self.search, width=24, relief='flat', bg=T['surface'], fg=T['ink'], insertbackground=T['ink'], font=self.f(11), bd=0, highlightthickness=0).pack(side='left', padx=8, pady=8)
        tk.Label(tb, text='Search order ID', bg=T['bg'], fg=T['muted'], font=self.f(9)).pack(side='left', padx=8)
        self.chips = {}; chips = tk.Frame(r, bg=T['bg'], padx=16); chips.pack(fill='x', pady=(0, 8))
        for key in ['ALL'] + k.STAGES + ['INVALID']:
            l = tk.Label(chips, font=self.f(10, 'bold'), padx=12, pady=6, cursor='hand2'); l.pack(side='left', padx=(0, 6)); l.bind('<Button-1>', lambda e, v=key: self.filter.set(v)); self.chips[key] = l
        foot = tk.Frame(r, bg=T['surface'], highlightthickness=1, highlightbackground=T['border']); foot.pack(side='bottom', fill='x')
        self.dot = tk.Canvas(foot, width=14, height=14, bg=T['surface'], highlightthickness=0); self.dot.pack(side='left', padx=(14, 6), pady=8)
        self.dot_id = self.dot.create_oval(2, 2, 12, 12, fill='#E58A00', outline='')
        tk.Label(foot, textvariable=self.note, bg=T['surface'], fg=T['ink'], font=self.f(10), anchor='w', justify='left', wraplength=1100).pack(side='left', fill='x', expand=True, pady=6)
        tk.Label(foot, text='Scroll: wheel / scrollbars · Shift+wheel for sideways', bg=T['surface'], fg=T['muted'], font=self.f(9)).pack(side='right', padx=14)
        # the board scrolls sideways when the window is narrower than the lanes; each lane scrolls up/down
        self.board = ScrollArea(r, T['bg'], hscroll=True, vscroll=False, minwidth=LANE_MIN * 4, fill_height=True); self.board.pack(fill='both', expand=True, padx=8, pady=(0, 8))
        body = self.board.inner; self.columns = {}
        for i, s in enumerate(k.STAGES + ['INVALID']):
            body.columnconfigure(i, weight=1, uniform='lane'); body.rowconfigure(0, weight=1)
            lane = tk.Frame(body, bg=T['lane'], highlightthickness=1, highlightbackground=T['border']); lane.grid(row=0, column=i, sticky='nsew', padx=5)
            tk.Frame(lane, bg=ACCENT[s], height=5).pack(fill='x'); top = tk.Frame(lane, bg=T['lane'], padx=12, pady=10); top.pack(fill='x')
            tk.Label(top, text=LABELS[s], font=self.f(13, 'bold'), fg=T['ink'], bg=T['lane']).pack(side='left')
            count = tk.Label(top, font=self.f(10, 'bold'), bg=ACCENT[s], fg='white', padx=10, pady=1); count.pack(side='right')
            area = ScrollArea(lane, T['lane'], hscroll=False, vscroll=True); area.pack(fill='both', expand=True); self.columns[s] = (lane, count, area)
        self.render(); self.paint_status(); self.paint_clock()

    def toggle_theme(self): self.theme = 'dark' if self.theme == 'light' else 'light'; self.build()
    def fullscreen(self): self.root.attributes('-fullscreen', not bool(self.root.attributes('-fullscreen')))
    def paint_status(self):
        try: self.dot.itemconfigure(self.dot_id, fill={'ok': '#2E9B57', 'warn': '#E58A00', 'bad': '#D14343'}[self.status_level])
        except tk.TclError: pass
    def say(self, text, level='ok'):
        if self.note.get() != text: self.note.set(text)
        if level != self.status_level: self.status_level = level; self.paint_status()
    def paint_clock(self):
        try:
            setcfg(self.clock, text=dt.datetime.now(TZ).strftime('%a %d %b  %H:%M:%S') + '  (Taiwan, UTC+8)')
            setcfg(self.updated, text='Waiting for first update…' if not self.last_ok else 'Last update ' + self.last_ok.strftime('%H:%M:%S'))
        except tk.TclError: pass
    def clock_tick(self):
        if self.closed: return
        self.paint_clock(); self.tickn += 1
        if self.tickn % 5 == 0: self.refresh_ages()
        self.root.after(1000, self.clock_tick)

    # ---------- data (logic unchanged) ----------
    def tick(self):
        if not self.closed: self.refresh(); self.root.after(10000, self.tick)
    def submit(self, fn, callback, kind):
        if kind == 'read':
            if self.reading or self.writing: return
            self.reading = True
        else:
            if self.writing: return
            self.writing, self.fresh = True, False; self.sync_buttons(); self.say('Updating order…', 'warn')
        fut = self.pool.submit(fn)
        def poll():
            if self.closed: return
            if not fut.done(): self.root.after(100, poll); return
            if kind == 'read': self.reading = False
            else: self.writing = False
            try: result = fut.result()
            except Exception as e: self.fresh = False; self.sync_buttons(); self.say('AWS operation failed; displayed data may be stale. It will retry automatically. ' + str(e)[:400], 'bad'); return
            callback(result)
        self.root.after(100, poll)
    def refresh(self):
        if self.demo:
            if not self.orders:
                now = dt.datetime.now(TZ); menu = [('Margherita', 'medium', 'classic', []), ('Pepperoni', 'large', 'classic', []), ('BBQ Chicken', 'medium', 'thin', []), ('Diavola', 'large', 'cheese-stuffed', []),
                    ('Garden Veggie', 'small', 'classic', []), ('Build your own', 'medium', 'classic', ['Extra cheese', 'Olives']), ('Four Cheese', 'medium', 'classic', []), ('Funghi', 'large', 'thin', []), ('Hawaiian', 'medium', 'classic', [])]
                stat = k.STAGES + ['READY', 'BAKING', 'RECEIVED', 'QUALITY_CHECK', 'RECEIVED']
                demo = [{'orderId': f'DEMO-{i + 1:03}', 'createdAt': (now - dt.timedelta(minutes=i * 4 + 1)).isoformat(), 'status': stat[i], 'total': str(220 + i * 45),
                    'items': [{'qty': 1 + i % 2, 'name': menu[i][0], 'size': menu[i][1], 'crust': menu[i][2], 'extras': menu[i][3]}] + ([{'qty': 1, 'name': 'Margherita', 'size': 'small', 'crust': 'classic', 'extras': []}] if i % 3 == 0 else [])} for i in range(9)]
                demo.append({'orderId': 'DEMO-CUSTOM-001', 'createdAt': (now - dt.timedelta(minutes=2)).isoformat(), 'status': 'RECEIVED', 'total': '1320',
                    'items': [{'qty': 1, 'name': n, 'size': 'medium', 'crust': 'classic', 'extras': (['Olives', 'Red onion', 'Pineapple'] if n == 'Build your own' else [])} for n in ['Margherita', 'Pepperoni', 'BBQ Chicken', 'Garden Veggie', 'Build your own', 'Diavola', 'Funghi', 'Hawaiian', 'Four Cheese', 'Margherita']]})
                demo.append({'orderId': 'DEMO-BAD', 'createdAt': now.isoformat(), 'status': 'PAID??', 'total': '0', 'items': []}); self.loaded(demo)
            return
        self.submit(k.fetch, self.loaded, 'read')
    def loaded(self, orders):
        self.fresh = True; self.last_ok = dt.datetime.now(TZ); ids = {o['orderId'] for o in orders}
        new = ids - self.seen if self.seen is not None else set(); self.seen = ids; self.orders = sorted(orders, key=k.timestamp, reverse=True)
        for i in new: self.new_until[i] = time.time() + 30
        if new and self.sound.get(): self.root.bell()
        self.say(('Offline sample data. No AWS calls. ' if self.demo else 'Live read successful · refreshes every 10 seconds. ') + (f'New orders: {len(new)}' if new else ''), 'ok')
        self.render(); self.sync_buttons()

    # ---------- drawing: only changed lanes are rebuilt ----------
    def age_style(self, o, s):
        T = self.T; m = age_minutes(o)
        if s == 'READY': return ('Completed', *T['idle'])
        if s == 'INVALID': return ('Needs review', *T['late'])
        pal = T['idle'] if m is None else T['ok'] if m < 10 else T['warn'] if m < 20 else T['late']
        return (elapsed(o), *pal)
    def refresh_ages(self):
        for lst in self.ages.values():
            for lbl, o, s in lst:
                txt, bg, fg = self.age_style(o, s); setcfg(lbl, text=txt, bg=bg, fg=fg)
    def sync_buttons(self):
        ok = self.writes and self.fresh and not self.writing
        for lst in self.actions.values():
            for b in lst:
                try: self.paint_button(b, ok)
                except tk.TclError: pass
    def render(self):
        T = self.T; day = today_orders(self.orders); counts = {s: sum(stage(o) == s for o in self.orders) for s in k.STAGES + ['INVALID']}
        setcfg(self.kpi['all'], text=str(len(self.orders))); setcfg(self.kpi['today'], text=str(len(day)))
        setcfg(self.kpi['active'], text=str(sum(counts[s] for s in k.STAGES[:-1]))); setcfg(self.kpi['ready'], text=str(counts['READY']))
        setcfg(self.kpi['value'], text=amount(sum((money(o) for o in day), Decimal(0))))
        for key, l in self.chips.items():
            n = len(self.orders) if key == 'ALL' else counts[key]; on = self.filter.get() == key
            setcfg(l, text=f"{'All' if key == 'ALL' else LABELS[key]}  {n}", bg=T['wine'] if on else T['chip'], fg='white' if on else T['ink'])
        q, now, visible = self.search.get().lower(), time.time(), 0
        for s, (lane, count, area) in self.columns.items():
            rows = [o for o in self.orders if stage(o) == s]; setcfg(count, text=str(len(rows)))
            if self.filter.get() not in ('ALL', s) or (s == 'INVALID' and not rows and self.filter.get() == 'ALL'):
                if lane.winfo_manager(): lane.grid_remove()
                continue
            if not lane.winfo_manager(): lane.grid()
            visible += 1; shown = [o for o in rows if q in str(o.get('orderId', '')).lower()]
            sig = (self.theme, bool(rows), tuple((str(o.get('orderId')), str(o.get('status')), str(o.get('total')), str(o.get('createdAt')), repr(o.get('items')), self.new_until.get(o.get('orderId'), 0) > now) for o in shown))
            if self.sigs.get(s) == sig: continue
            self.sigs[s] = sig; y = area.cv.yview()[0]
            for w in area.inner.winfo_children(): w.destroy()
            self.ages[s], self.actions[s] = [], []
            if not shown: tk.Label(area.inner, text='No orders' if not rows else 'No matches', fg=T['muted'], bg=T['lane'], font=self.f(11), pady=30).pack(fill='x')
            for o in shown: self.card(area.inner, o, s)
            area.cv.after(30, lambda a=area, v=y: a.to(v))
        self.board.set_minwidth(LANE_MIN * max(visible, 1))
    def card(self, frame, o, s):
        T = self.T; wrap = tk.Frame(frame, bg=T['lane']); wrap.pack(fill='x', padx=8, pady=6)
        card = tk.Frame(wrap, bg=T['surface'], highlightthickness=1, highlightbackground=T['border']); card.pack(fill='x')
        tk.Frame(card, bg=ACCENT[s], width=6).pack(side='left', fill='y'); b = tk.Frame(card, bg=T['surface'], padx=12, pady=10); b.pack(side='left', fill='x', expand=True)
        row = tk.Frame(b, bg=T['surface']); row.pack(fill='x'); tk.Label(row, text=short_id(o), font=self.f(11, 'bold'), fg=T['ink'], bg=T['surface']).pack(side='left')
        if self.new_until.get(o.get('orderId'), 0) > time.time(): self.pill(row, 'NEW', TOMATO, 'white', 8).pack(side='right')
        tk.Label(b, text=k.localtime(o), font=self.f(9), fg=T['muted'], bg=T['surface']).pack(anchor='w')
        tk.Label(b, text=amount(money(o)), font=self.f(17, 'bold'), fg=T['ink'], bg=T['surface']).pack(anchor='w', pady=(4, 2))
        txt, bg, fg = self.age_style(o, s); chip = self.pill(b, txt, bg, fg, 8); chip.pack(anchor='w', pady=(0, 6)); self.ages[s].append((chip, o, s))
        for item in (o.get('items') or [])[:4]:
            tk.Label(b, text=f"{item.get('qty', '?')} × {item.get('name', 'Pizza')}", font=self.f(10, 'bold'), fg=T['ink'], bg=T['surface'], wraplength=190, justify='left').pack(anchor='w')
            sub = ' · '.join(str(x).replace('-', ' ').title() for x in (item.get('size'), item.get('crust')) if x)
            if item.get('extras'): sub += ('  + ' if sub else '+ ') + ', '.join(map(str, item['extras']))
            if sub: tk.Label(b, text=sub, font=self.f(9), fg=T['muted'], bg=T['surface'], wraplength=190, justify='left').pack(anchor='w')
        if len(o.get('items') or []) > 4: tk.Label(b, text=f"+{len(o['items']) - 4} more items · open View details", font=self.f(9), fg=T['muted'], bg=T['surface']).pack(anchor='w')
        if s == 'INVALID': tk.Label(b, text='Status: ' + str(o.get('status')), font=self.f(9), fg=ACCENT['INVALID'], bg=T['surface'], wraplength=190).pack(anchor='w', pady=(4, 0))
        self.button(b, 'View details', lambda a=o: self.details(a)).pack(fill='x', pady=(10, 4))
        if s in k.STAGES[:-1]:
            ab = self.button(b, '→ ' + ACTIONS[s], lambda a=o: self.update(a), primary=True, state='normal' if (self.writes and self.fresh and not self.writing) else 'disabled'); ab.pack(fill='x'); self.actions[s].append(ab)

    # ---------- order details: resizable, scrollable ----------
    def details(self, o):
        T = self.T; s = stage(o); win = tk.Toplevel(self.root); win.title('Order details'); win.configure(bg=T['surface']); win.transient(self.root)
        sw, sh = win.winfo_screenwidth(), win.winfo_screenheight(); w, h = min(580, int(sw * .92)), min(800, int(sh * .86))
        win.geometry(f'{w}x{h}+{max(0, self.root.winfo_rootx() + 40)}+{max(0, self.root.winfo_rooty() + 30)}'); win.minsize(380, 340)
        hd = tk.Frame(win, bg=ACCENT[s], padx=20, pady=14); hd.pack(fill='x')
        idl = tk.Label(hd, text=str(o.get('orderId', '?')), font=self.f(13, 'bold'), fg='white', bg=ACCENT[s], justify='left', anchor='w', wraplength=w - 50); idl.pack(fill='x')
        tk.Label(hd, text=f"{LABELS[s]} · {k.localtime(o)}", font=self.f(10), fg='white', bg=ACCENT[s]).pack(anchor='w')
        win.bind('<Configure>', lambda e: setcfg(idl, wraplength=max(200, win.winfo_width() - 50)) if e.widget is win else None)
        tot = tk.Frame(win, bg=T['surface'], padx=20, pady=10); tot.pack(fill='x')
        tk.Label(tot, text=amount(money(o)), font=self.f(26, 'bold'), fg=T['ink'], bg=T['surface']).pack(anchor='w')
        tk.Label(tot, text='Demo order value · no payment collected', font=self.f(9), fg=T['muted'], bg=T['surface']).pack(anchor='w')
        foot = tk.Frame(win, bg=T['surface'], padx=20, pady=12); foot.pack(side='bottom', fill='x')
        def copy(): self.root.clipboard_clear(); self.root.clipboard_append(str(o.get('orderId', ''))); self.say('Order ID copied to clipboard.', 'ok')
        self.button(foot, 'Close', win.destroy, primary=True).pack(side='right'); self.button(foot, 'Copy order ID', copy).pack(side='right', padx=8)
        tk.Label(foot, text='Wheel / arrow keys scroll · Shift+wheel sideways', font=self.f(9), fg=T['muted'], bg=T['surface']).pack(side='left')
        area = ScrollArea(win, T['surface'], hscroll=True, vscroll=True, minwidth=0); area.pack(fill='both', expand=True)
        box = tk.Frame(area.inner, bg=T['surface'], padx=20, pady=6); box.pack(fill='both', expand=True)
        items = o.get('items') or []
        tk.Label(box, text=f'{len(items)} item line' + ('s' if len(items) != 1 else ''), font=self.f(9, 'bold'), fg=T['muted'], bg=T['surface']).pack(anchor='w')
        for i in items:
            tk.Label(box, text=f"{i.get('qty', '?')} × {i.get('name', 'Pizza')}", font=self.f(12, 'bold'), fg=T['ink'], bg=T['surface'], anchor='w').pack(fill='x', pady=(10, 0))
            sub = ' · '.join(str(x).replace('-', ' ').title() for x in (i.get('size'), i.get('crust')) if x) + ('\nExtras: ' + ', '.join(map(str, i.get('extras') or [])) if i.get('extras') else '')
            tk.Label(box, text=sub, font=self.f(10), fg=T['muted'], bg=T['surface'], justify='left', anchor='w', wraplength=w - 80).pack(fill='x')
        if not items: tk.Label(box, text='No items recorded.', fg=T['muted'], bg=T['surface'], font=self.f(10)).pack(anchor='w', pady=8)
        for key, kw in {'<Up>': dict(delta=120), '<Down>': dict(delta=-120), '<Left>': dict(delta=120, horizontal=True), '<Right>': dict(delta=-120, horizontal=True)}.items(): win.bind(key, lambda e, kw=kw: area.scroll(**kw))
        win.bind('<Prior>', lambda e: area.scroll(0, pages=-1)); win.bind('<Next>', lambda e: area.scroll(0, pages=1)); win.bind('<Home>', lambda e: area.to(0)); win.bind('<End>', lambda e: area.to(1))
        win.bind('<Escape>', lambda e: win.destroy()); win.focus_set()
    def update(self, o):
        if not self.writes or self.writing or not self.fresh or stage(o) not in k.STAGES[:-1]: return
        target = k.STAGES[k.STAGES.index(o['status']) + 1]
        if messagebox.askyesno('Confirm update', f"{o['orderId']}\n{LABELS[o['status']]} → {LABELS[target]}?", parent=self.root): self.submit(lambda: k.advance(o), lambda _: self.refresh(), 'write')
    def close(self): self.closed = True; self.pool.shutdown(wait=False, cancel_futures=True); self.root.destroy()

if __name__ == '__main__':
    p = argparse.ArgumentParser(); p.add_argument('--enable-writes', action='store_true'); p.add_argument('--demo', action='store_true'); p.add_argument('--dark', action='store_true', help='start in the dark theme'); a = p.parse_args()
    try:
        import ctypes; ctypes.windll.shcore.SetProcessDpiAwareness(1)   # crisp text on high-DPI Windows screens
    except Exception: pass
    root = tk.Tk(); Board(root, a.enable_writes, a.demo, a.dark); root.mainloop()

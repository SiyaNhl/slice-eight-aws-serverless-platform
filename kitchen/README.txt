Slice Eight V14.4 | Private kitchen board (smooth + scrolling)
Extract to a NEW directory, keeping your working V14.3 / V14.2 / V14.1 as fallback.
Requires Python with Tkinter and an authenticated AWS CLI (us-east-1) for live data.

WHAT'S NEW IN V14.4 (display only; the look is unchanged)
1. No more flicker. Before, every 10-second refresh rebuilt every order card (twice) and briefly greyed out the buttons. Now a lane is redrawn only when one of its orders actually changes, the age chips ("12 min since order") update in place, and the buttons stay steady during background refreshes. Your scroll position in each lane is kept when a lane does change.
2. Scrolling works everywhere.
   - Mouse wheel scrolls the lane under the pointer, including when the pointer is over an order card (this was broken before).
   - Each lane has its own scrollbar. If the window is narrower than the lanes, a sideways scrollbar appears at the bottom of the board. Shift + wheel scrolls sideways.
3. Order details window: resizable, with a vertical and (if needed) horizontal scrollbar, the full order ID (wrapped), a "Copy order ID" button, and Close always visible. Arrow keys, Page Up/Down, Home and End scroll it. Esc closes it.
4. Cards that have more than 4 item lines say "+N more items" and View details shows every line.

UNCHANGED (data and safety rules)
kitchen.py is identical to V14.2/V14.3. Status updates still need --enable-writes, a confirmation dialog, and the existing conditional update, so a concurrent status change is never overwritten. If an AWS read fails, update buttons are disabled until the next successful read. Demo mode never calls AWS. Invalid statuses stay in their own lane and are never changed automatically. Demo order value is the sum of recorded totals for orders created today in Taiwan time; it is not revenue. Age is time since order creation, not actual preparation time.

LAUNCHERS
Launch-Kitchen.bat       read-only live board
Launch-Management.bat    enables status updates (each update asks for confirmation)
Launch-Kitchen-Dark.bat  read-only live board, dark theme
Launch-Demo.bat          offline sample data, no AWS calls (try this first)
Or run: python dashboard.py [--demo] [--dark] [--enable-writes]
F11 toggles fullscreen, Escape exits fullscreen.

TESTING NOTE
Checked on Linux with a virtual display and a simulated AWS layer: unchanged data causes no redraw, a changed order redraws only its own lane, wheel and Shift+wheel scrolling, the sideways scrollbar, the scrollable details window, and the update flow (confirm, conditional advance, re-read). It has not been run on Windows or against live AWS from this package, so confirm on your machine. Never publish credentials, screenshots of live orders, or this private data. Refresh temporary credentials when they expire.

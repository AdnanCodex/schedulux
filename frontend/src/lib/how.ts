// Original module banner help text, verbatim.
export const HOW: Record<string, string[]> = {
  "cpu": [
    "Four processes are loaded. Edit arrival, burst and priority in the table, + Add, remove, Randomize, or load a preset.",
    "Pick a scheduling type and algorithm. Round Robin uses the time quantum.",
    "Press Play or drag the slider and watch the ready queue, CPU and finished lanes."
  ],
  "thr": [
    "Three processes are ready; create more with burst, priority and an optional I/O plan.",
    "Step time forward. Click a row for its PCB; try Fork, I/O request, Kill, Remove or Clear all.",
    "Open the Threads tab — an example is loaded — and edit it to compare the two models."
  ],
  "sync": [
    "Pick a problem card. Each one is set up with a ready example.",
    "Step or Auto and read What just happened.",
    "Change counts, sizes and strategy and press Start, or Clear and set up your own."
  ],
  "pg": [
    "A reference string is loaded; edit it, add pages one by one, remove or clear.",
    "Change the number of frames and pick an algorithm.",
    "Read the frame table, then compare all five algorithms on the same string."
  ],
  "ct": [
    "Block and process sizes are loaded; edit, add, remove or clear them.",
    "Pick First, Best, Worst or Next Fit and read the memory map.",
    "Compare how many processes each strategy places."
  ],
  "vm": [
    "Page setup and addresses are loaded and translated.",
    "Restart steps and Step to see TLB, page table and faults one by one; add, remove or clear addresses.",
    "Edit the timings, or apply measured device timings, for effective access time."
  ],
  "disk": [
    "Disk size, head position and a request queue are loaded ready.",
    "Choose an algorithm and direction, then Play or drag the step slider.",
    "Edit, add, remove or clear requests and compare total head movement across all six algorithms."
  ],
  "fs": [
    "A disk with files and a folder is loaded ready.",
    "Select items to read, grow, rename, remove or change permissions.",
    "Create your own files and folders, or format a blank disk of your chosen size."
  ],
  "bk": [
    "A safe example is loaded. Edit Allocation, Max and Available, or add/remove processes and resources.",
    "Draw the graph yourself: + Process / + Resource places a node where you tap, Move drags nodes, Connect draws an allocation (solid) or need (dashed) edge with units. Drawing updates the matrices; editing matrices redraws the graph. Green numbers = safe order, red = stuck.",
    "Step the safety algorithm, then test and apply a resource request. Clear drawing or Clear all to start from a blank canvas."
  ],
  "rag": [
    "A deadlock example is loaded. Place and drag process circles and resource squares anywhere — any graph shape you like.",
    "Connect is general: click any node and every node is listed (processes and resources together, plus a self-loop), nothing disabled. Any pair, duplicates and self-loops can connect with your choice of direction (either way, both, undirected), type/label (Allocation, Request or custom), style and units. A smart suggestion prefills the sensible choice with a reason and a live consequence preview (safe, deadlock cycle, free instance, over-allocation) — override it freely.",
    "Suggest next gives up to three ranked optional connections (isolated nodes first, missing opposite edge, safest step) and a one-tap deadlock fix when needed. Only standard Allocation R → P and Request P → R count for deadlock; general edges are visual only. Click a connection to edit it; click a resource in Move to set instances."
  ],
  "perf": [
    "Press Run benchmark and wait a few seconds.",
    "Read the measured speeds and latency chart.",
    "Apply the numbers to Virtual memory, or Clear results to start over."
  ]
};

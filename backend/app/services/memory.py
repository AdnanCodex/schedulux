"""Page replacement and contiguous allocation.

Mirrors the frontend pageSim()/ctSim() semantics exactly, including the
Clock hand/reference-bit behaviour, LFU tie-break by last use, and the
next-fit pointer updating only on a successful allocation.
Created by Muhammad Adnan
"""

PAGE_ALGORITHMS = ["fifo", "lru", "opt", "lfu", "clock"]
ALLOCATION_ALGORITHMS = ["first", "best", "worst", "next"]


def _page_sim(algorithm, references, frames):
    fr = []
    steps = []
    faults = 0
    ptr = 0
    hand = 0
    bit = []
    last = {}
    cnt = {}
    for x, p in enumerate(references):
        hit = p in fr
        slot = -1
        if hit:
            cnt[p] += 1
            if algorithm == "clock":
                bit[fr.index(p)] = 1
        else:
            faults += 1
            if len(fr) < frames:
                fr.append(p)
                bit.append(1)
                slot = len(fr) - 1
            else:
                v = 0
                if algorithm == "fifo":
                    v = ptr
                    ptr = (ptr + 1) % frames
                elif algorithm == "lru":
                    for i, q in enumerate(fr):
                        if last[q] < last[fr[v]]:
                            v = i
                elif algorithm == "lfu":
                    for i, q in enumerate(fr):
                        if cnt[q] < cnt[fr[v]] or (
                                cnt[q] == cnt[fr[v]] and last[q] < last[fr[v]]):
                            v = i
                elif algorithm == "opt":
                    def next_use(q):
                        for k in range(x + 1, len(references)):
                            if references[k] == q:
                                return k
                        return float("inf")
                    for i, q in enumerate(fr):
                        if next_use(q) > next_use(fr[v]):
                            v = i
                else:  # clock
                    while bit[hand]:
                        bit[hand] = 0
                        hand = (hand + 1) % frames
                    v = hand
                    hand = (hand + 1) % frames
                    bit[v] = 1
                fr[v] = p
                slot = v
            cnt[p] = 1
        last[p] = x
        steps.append({"page": p, "frames": fr[:], "hit": hit, "slot": slot})
    return steps, faults


def page_replacement(algorithm, references, frames):
    steps, faults = _page_sim(algorithm, references, frames)
    hits = len(references) - faults
    return {
        "algorithm": algorithm,
        "steps": steps,
        "faults": faults,
        "hits": hits,
        "hit_ratio": hits / len(references) if references else 0.0,
        "comparison": {a: _page_sim(a, references, frames)[1]
                       for a in PAGE_ALGORITHMS},
    }


def _ct_sim(algorithm, blocks, processes):
    free = list(blocks)
    allocation = []
    block_processes = [[] for _ in blocks]
    n = len(blocks)
    last = 0
    for i, s in enumerate(processes):
        j = -1
        if algorithm == "first":
            j = next((k for k, f in enumerate(free) if f >= s), -1)
        elif algorithm == "best":
            for k, f in enumerate(free):
                if f >= s and (j < 0 or f < free[j]):
                    j = k
        elif algorithm == "worst":
            for k, f in enumerate(free):
                if f >= s and (j < 0 or f > free[j]):
                    j = k
        else:  # next fit: search starts at the last successful block
            for o in range(n):
                k = (last + o) % n
                if free[k] >= s:
                    j = k
                    break
        if j >= 0:
            free[j] -= s
            block_processes[j].append(i)
            last = j
        allocation.append(j if j >= 0 else None)
    return free, allocation, block_processes


def allocation(algorithm, blocks, processes):
    free, alloc, block_processes = _ct_sim(algorithm, blocks, processes)
    return {
        "algorithm": algorithm,
        "free": free,
        "allocation": alloc,
        "block_processes": block_processes,
        "allocated": sum(1 for j in alloc if j is not None),
        "comparison": {
            a: sum(1 for j in _ct_sim(a, blocks, processes)[1] if j is not None)
            for a in ALLOCATION_ALGORITHMS
        },
    }

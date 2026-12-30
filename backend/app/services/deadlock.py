"""Deadlock detection over a resource-allocation graph.

Mirrors the frontend rgStd()/rgDetect()/findCycle() exactly: only standard
edges count (Allocation Resource -> Process, Request Process -> Resource;
both/none directions and self-loops are visual only, units default to 1),
then the multi-instance reduction algorithm decides who is deadlocked.
Created by Muhammad Adnan
"""


def standard_edge(edge):
    """Return the standard edge dict, or None for a visual-only edge."""
    a, b, direction = edge["a"], edge["b"], edge["dir"]
    if a == b or direction in ("both", "none"):
        return None
    frm, to = (b, a) if direction == "ba" else (a, b)
    units = 1 if edge.get("units") is None else edge["units"]
    kind = edge.get("kind")
    if kind == "alloc" and frm[0] == "R" and to[0] == "P":
        return {"p": to, "r": frm, "kind": "alloc",
                "from": frm, "to": to, "units": units}
    if kind == "request" and frm[0] == "P" and to[0] == "R":
        return {"p": frm, "r": to, "kind": "request",
                "from": frm, "to": to, "units": units}
    return None


def find_cycle(pairs):
    """First directed cycle, DFS in adjacency insertion order (JS findCycle)."""
    adj = {}
    for a, b in pairs:
        adj.setdefault(a, []).append(b)
    color = {}  # 1 = on stack, 2 = done
    stack = []
    for root in adj:
        if color.get(root):
            continue
        color[root] = 1
        stack.append(root)
        frames = [(root, 0)]
        while frames:
            node, idx = frames[-1]
            neighbours = adj.get(node, [])
            if idx < len(neighbours):
                frames[-1] = (node, idx + 1)
                nxt = neighbours[idx]
                if color.get(nxt) == 1:
                    return stack[stack.index(nxt):]
                if not color.get(nxt):
                    color[nxt] = 1
                    stack.append(nxt)
                    frames.append((nxt, 0))
            else:
                frames.pop()
                stack.pop()
                color[node] = 2
    return None


def detect(nodes, instances, edges):
    procs = [x for x in nodes if x[0] == "P"]
    resources = [x for x in nodes if x[0] == "R"]
    # Referenced but unlisted nodes still take part (the frontend always
    # lists them; this just keeps the API from failing on a partial list).
    for r in instances:
        if r not in resources:
            resources.append(r)
    std = []
    for edge in edges:
        s = standard_edge(edge)
        if s is None:
            continue
        std.append(s)
        if s["p"] not in procs:
            procs.append(s["p"])
        if s["r"] not in resources:
            resources.append(s["r"])

    alloc = {p: {} for p in procs}
    req = {p: {} for p in procs}
    allocated = {r: 0 for r in resources}
    for s in std:
        if s["kind"] == "alloc":
            alloc[s["p"]][s["r"]] = alloc[s["p"]].get(s["r"], 0) + s["units"]
            allocated[s["r"]] += s["units"]
        else:
            req[s["p"]][s["r"]] = req[s["p"]].get(s["r"], 0) + s["units"]

    available = {}
    over_allocated = []
    for r in resources:
        total = 1 if instances.get(r) is None else instances[r]
        available[r] = total - allocated[r]
        if available[r] < 0:
            over_allocated.append({"resource": r, "allocated": allocated[r],
                                   "total": total})

    work = {r: max(0, available[r]) for r in resources}
    # A process holding nothing is already finished (but not in the order).
    finish = {p: all(v == 0 for v in alloc[p].values()) for p in procs}
    order = []
    progress = True
    while progress:
        progress = False
        for p in procs:
            if finish[p]:
                continue
            if all(req[p].get(r, 0) <= work[r] for r in resources):
                finish[p] = True
                order.append(p)
                progress = True
                for r in resources:
                    work[r] += alloc[p].get(r, 0)

    deadlocked = [p for p in procs if not finish[p]]
    waiting = [p for p in procs
               if p not in deadlocked
               and any(req[p].get(r, 0) > max(0, available[r])
                       for r in resources)]
    if deadlocked:
        cycle = find_cycle([(s["from"], s["to"]) for s in std
                            if s["p"] in deadlocked])
    else:
        cycle = find_cycle([(s["from"], s["to"]) for s in std])
    return {
        "deadlocked": deadlocked,
        "order": order,
        "waiting": waiting,
        "cycle": cycle,
        "available": available,
        "over_allocated": over_allocated,
        "standard_edges": len(std),
        "visual_edges": len(edges) - len(std),
    }

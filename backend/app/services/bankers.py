"""Banker's algorithm. Mirrors the frontend bankers()/bankReq() exactly:
repeated left-to-right safety passes and the same grant/deny messages.
Created by Muhammad Adnan
"""


def safety(allocation, maximum, available):
    n = len(allocation)
    need = [[maximum[i][j] - allocation[i][j] for j in range(len(available))]
            for i in range(n)]
    work = list(available)
    finished = [False] * n
    sequence = []
    steps = []
    progress = True
    while progress:
        progress = False
        for i in range(n):
            if finished[i] or not all(need[i][j] <= work[j]
                                      for j in range(len(work))):
                continue
            step = {"process": i, "work": work[:], "need": need[i][:]}
            for j in range(len(work)):
                work[j] += allocation[i][j]
            step["after"] = work[:]
            steps.append(step)
            finished[i] = True
            sequence.append(i)
            progress = True
    return {
        "need": need,
        "safe": len(sequence) == n,
        "sequence": sequence,
        "steps": steps,
        "stuck": [i for i in range(n) if not finished[i]],
        "work": work,
    }


def request(allocation, maximum, available, process, req):
    need = [maximum[process][j] - allocation[process][j]
            for j in range(len(available))]
    denied = {"granted": False, "allocation": None,
              "available": None, "sequence": None}
    if len(req) != len(available) or any(
            not isinstance(x, int) or isinstance(x, bool) or x < 0 for x in req):
        return {**denied,
                "reason": "Request must be non-negative whole numbers, "
                          "one per resource type."}
    if any(req[j] > need[j] for j in range(len(req))):
        return {**denied,
                "reason": f"Denied: P{process} asks for more than its remaining "
                          f"need ({' '.join(str(x) for x in need)})."}
    if any(req[j] > available[j] for j in range(len(req))):
        return {**denied,
                "reason": f"P{process} must wait: not enough resources are "
                          f"available ({' '.join(str(x) for x in available)})."}
    new_alloc = [row[:] for row in allocation]
    new_avail = [available[j] - req[j] for j in range(len(req))]
    new_alloc[process] = [new_alloc[process][j] + req[j]
                          for j in range(len(req))]
    result = safety(new_alloc, maximum, new_avail)
    if result["safe"]:
        seq = " → ".join(f"P{x}" for x in result["sequence"])
        return {
            "granted": True,
            "reason": f"Granted: the new state is safe. Safe sequence: {seq}.",
            "allocation": new_alloc,
            "available": new_avail,
            "sequence": result["sequence"],
        }
    return {**denied,
            "reason": "Denied: granting this request would leave the system "
                      "in an unsafe state."}

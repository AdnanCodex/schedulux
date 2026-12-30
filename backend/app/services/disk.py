"""Disk scheduling. Mirrors the frontend diskSim() exactly, including
SCAN/C-SCAN visiting a disk end only when the other side is non-empty.
Created by Muhammad Adnan
"""

ALGORITHMS = ["fcfs", "sstf", "scan", "cscan", "look", "clook"]


def _disk_sim(algorithm, requests, head, size, direction):
    path = [head]
    down = direction == "down"
    up = sorted(r for r in requests if r >= head)
    lo = sorted((r for r in requests if r < head), reverse=True)
    if algorithm == "fcfs":
        path += requests
    elif algorithm == "sstf":
        pending = list(requests)
        pos = head
        while pending:
            k = 0
            for i, r in enumerate(pending):
                if abs(r - pos) < abs(pending[k] - pos):
                    k = i
            pos = pending.pop(k)
            path.append(pos)
    elif algorithm == "scan":
        if down:
            path += lo
            if up:
                path.append(0)
                path += up
        else:
            path += up
            if lo:
                path.append(size - 1)
                path += lo
    elif algorithm == "cscan":
        if down:
            path += lo
            if up:
                path += [0, size - 1]
                path += list(reversed(up))
        else:
            path += up
            if lo:
                path += [size - 1, 0]
                path += list(reversed(lo))
    elif algorithm == "look":
        path += (lo + up) if down else (up + lo)
    else:  # clook
        path += (lo + list(reversed(up))) if down else (up + list(reversed(lo)))
    total = sum(abs(path[i] - path[i - 1]) for i in range(1, len(path)))
    return path, total


def simulate(algorithm, requests, head, size, direction):
    path, total = _disk_sim(algorithm, requests, head, size, direction)
    return {
        "algorithm": algorithm,
        "path": path,
        "total": total,
        "average": total / len(requests) if requests else 0.0,
        "comparison": {a: _disk_sim(a, requests, head, size, direction)[1]
                       for a in ALGORITHMS},
    }

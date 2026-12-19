#!/usr/bin/env python3
# Usage: python3 -I scripts/make-large-workspace.py <empty-folder>
"""Generate a 2,000-note workspace (~8 KB each) with tags and properties for Filter timing."""
import os, random, sys
random.seed(7)
root = sys.argv[1]
words = ("menu booking table guest coffee launch site copy review draft photo price season "
         "kitchen garden supplier order delivery invoice weekend brunch dinner tasting wine").split()
tags = [f"{a}/{b}" for a in ("project", "area", "topic", "status", "team", "client")
        for b in ("alpha", "beta", "gamma", "delta", "omega")]  # 30 nested tags
statuses = ["draft", "current", "review", "done", "archived"]
for i in range(2000):
    folder = os.path.join(root, f"folder-{i % 20:02d}")
    os.makedirs(folder, exist_ok=True)
    picked = random.sample(tags, random.randint(2, 4))
    fm = ["---", f"status: {random.choice(statuses)}", f"tags: [{', '.join(picked)}]",
          f"review: 2026-{random.randint(1,12):02d}-{random.randint(1,28):02d}",
          f"priority: {random.randint(1,5)}", "---", f"# Note {i:04d}", ""]
    body = []
    size = len("\n".join(fm))
    while size < 8000:
        line = " ".join(random.choice(words) for _ in range(14)) + f" [[Note {random.randint(0,1999):04d}]]."
        body.append(line); size += len(line) + 1
    with open(os.path.join(folder, f"Note {i:04d}.md"), "w") as f:
        f.write("\n".join(fm + body) + "\n")

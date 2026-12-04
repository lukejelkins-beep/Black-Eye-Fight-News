#!/usr/bin/env python3
"""Build the shared archive-backed UFC timeline, departed ratings and career highs."""
import os
import sys
from pathlib import Path


if __name__ == "__main__":
    # Execute in this process as a script so the replay's worker functions can be imported on spawn.
    script = Path(__file__).with_name("build-ufc-retired-ratings.py")
    os.execv(sys.executable, [sys.executable, str(script), *sys.argv[1:]])

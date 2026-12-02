"""Stream the original independently decodable groups from a theatre exit to its entrance."""
import argparse
import json
from pathlib import Path


def build(movie, manifest, destination):
    info = json.loads(manifest.read_text())[movie.parent.name]
    offsets = [info["offset"]]
    for size in info["sizes"]:
        offsets.append(offsets[-1] + size)
    source = movie.read_bytes()
    if len(source) != offsets[-1]:
        raise ValueError("Film does not match its frame index")
    group = info["group"]
    frames = len(offsets) - 1
    with destination.open("wb") as output:
        for start in reversed(range(0, frames, group)):
            output.write(source[offsets[start]:offsets[min(start+group, frames)]])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("movie", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    build(args.movie, args.manifest, args.destination)

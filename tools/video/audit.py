"""Compare encoded packet contents and presentation times before and after muxing."""
import hashlib
import subprocess


def stream_proof(src, selector):
    # Digest packet hashes separately from timestamps to distinguish a timebase change.
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        selector,
        "-show_data_hash",
        "sha256",
        "-show_entries",
        "packet=pts_time,size,data_hash",
        "-of",
        "compact=p=0:nk=0",
        src,
    ]
    output = subprocess.run(cmd, capture_output=True, check=True, timeout=3600)
    payload = hashlib.sha256()
    timing = hashlib.sha256()
    count = 0
    data_count = 0
    start = last = None
    for line in output.stdout.splitlines():
        if b"pts_time=" in line:
            v = line.split(b"pts_time=")[1].split(b"|")[0].strip()
            if v == b"N/A":
                raise ValueError("missing timestamp")
            t = round(float(v) * 1000000)
            if start is None:
                start = t
            last = max(last or t, t)
            timing.update(t.to_bytes(8, "big", signed=True))
            count += 1
        if b"data_hash=SHA256:" in line:
            buf = line.split(b"data_hash=SHA256:")[1][:64]
            payload.update(bytes.fromhex(buf.decode("ascii")))
            data_count += 1
    if output.stderr or not count or data_count != count:
        raise RuntimeError("ffprobe packet audit failed")
    return dict(
        count=count,
        packetSha256=payload.hexdigest(),
        ptsSha256=timing.hexdigest(),
        firstPTS_us=start,
        lastPTS_us=last,
    )

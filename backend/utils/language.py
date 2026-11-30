"""Pick English or Urdu from the characters in the message."""

URDU_RANGES = (
    (0x0600, 0x06FF),
    (0x0750, 0x077F),
    (0xFB50, 0xFDFF),
    (0xFE70, 0xFEFF),
)


def detect_language(text: str) -> str:
    for char in text:
        code = ord(char)
        if any(start <= code <= end for start, end in URDU_RANGES):
            return "ur"
    return "en"

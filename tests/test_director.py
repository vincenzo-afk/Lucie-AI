import re
from pathlib import Path

import pytest

from backend import config, director
from backend.tts_engine import align_words

AVATAR = Path(__file__).resolve().parent.parent / "frontend" / "js" / "avatar"


def test_cues_point_at_the_word_that_follows():
    text, cues = director.parse_script("[wave] Good morning, sleepyhead! [tilt_head] Did you dream?")
    assert text == "Good morning, sleepyhead! Did you dream?"
    assert cues == [{"word": 0, "action": "wave"}, {"word": 3, "action": "tilt_head"}]


def test_mid_sentence_emotion_and_trailing_direction():
    text, cues = director.parse_script("Oh no, [emotion:loving] come here [wink].")
    assert text == "Oh no, come here."
    assert cues == [{"word": 2, "emotion": "loving"}, {"word": 4, "action": "wink"}]


def test_unknown_directions_and_narration_are_never_spoken():
    text, cues = director.parse_script("[backflip] Hi *waves shyly* you [Head Nod] \U0001F495 yes [smile]")
    assert text == "Hi you yes"
    assert cues == [{"word": 2, "action": "nod"}]


@pytest.mark.parametrize("raw", [
    '{"emotion":"blush","intensity":9,"script":"[nod] Okay"}',
    '```json\n{"emotion":"blush","intensity":9,"script":"[nod] Okay"}\n```',
])
def test_reply_is_normalised(raw):
    reply = director.parse_reply(raw)
    assert reply == {"text": "Okay", "cues": [{"word": 0, "action": "nod"}], "emotion": "shy", "intensity": 1.0}


@pytest.mark.parametrize("raw", ["", "{}", '{"script": "cut off'])
def test_unusable_reply_is_an_error(raw):
    with pytest.raises(ValueError):
        director.parse_reply(raw)


def _keys(source: str, name: str) -> set[str]:
    block = source.split(f"export const {name} = {{", 1)[1].split("\n};", 1)[0]
    return set(re.findall(r"^  (\w+): \{", block, re.M))


def test_avatar_can_perform_everything_the_ai_may_ask_for():
    source = (AVATAR / "actions.js").read_text(encoding="utf-8")
    assert _keys(source, "ACTIONS") == set(config.ACTIONS)
    assert _keys(source, "EMOTIONS") == config.VALID_EMOTIONS


def test_word_alignment_survives_split_and_merged_tokens():
    words = align_words("It's 9:30, my love!", [(0.1, 0.2, "It's"), (0.4, 0.2, "9"), (0.6, 0.3, "30"), (1.0, 0.5, "my love")])
    assert [w["w"] for w in words] == ["It's", "9:30,", "my", "love!"]
    assert [(w["t"], w["d"]) for w in words] == [(0.1, 0.2), (0.4, 0.5), (1.0, 0.5), (1.0, 0.5)]

import argparse
import datetime
import json
import os
import random
import sys
from glob import glob
from time import sleep

# Allow importing sibling test modules regardless of the caller's cwd, without
# executing the CLI at import time.
CWD = os.path.dirname(__file__)
_SOURCE_DIR = os.path.dirname(os.path.abspath(__file__))
if _SOURCE_DIR not in sys.path:
    sys.path.insert(0, _SOURCE_DIR)

# Import the retail tests
import retail.mythic_plus
import retail.mythic_plus_drop_go
import retail.mythic_plus_ditch_into_raid
import retail.mythic_plus_repair
import retail.mythic_plus_no_boss
import retail.raid_wipe
import retail.raid_reset
import retail.raid_unknown_encounter
import retail.rated_2v2
import retail.rated_2v2_afk_out
import retail.rated_3v3
import retail.rated_battleground
import retail.rated_solo_shuffle
import retail.skirmish
import retail.wargame_3v3
import retail.zone_changes
import retail.beloren_boss_hp
import retail.raid_holy_priest_angel_death

# Import the classic tests
import classic.battleground
import classic.raid
import classic.rated_2v2
import classic.rated_2v2_double
import classic.rated_3v3
import classic.rated_3v3_force_stop
import classic.rated_5v5
import classic.rated_2v2_extra_units
import classic.rated_2v2_feign_death
import classic.mop_challenge_mode

# Import the era and forever tests
import era.raid
import forever.raid

# These variables are environment dependent, you may need to adjust them.
RETAIL_LOG_PATH = "C:/Program Files/World of Warcraft/_retail_/Logs"
CLASSIC_LOG_PATH = "C:/Program Files/World of Warcraft/_classic_/Logs"
ERA_LOG_PATH = "C:/Program Files/World of Warcraft/_classic_era_/Logs"
PTR_LOG_PATH = "C:/Program Files/World of Warcraft/_ptr_/Logs"
FOREVER_LOG_PATH = "C:/Program Files (x86)/World of Warcraft/_forever_/Logs"
STORAGE_PATH = "D:/wr-test"

RETAIL_TESTS = [
    retail.mythic_plus,
    retail.mythic_plus_drop_go,
    retail.mythic_plus_ditch_into_raid,
    retail.mythic_plus_repair,
    retail.mythic_plus_no_boss,
    retail.raid_reset,
    retail.raid_unknown_encounter,
    retail.raid_wipe,
    retail.rated_2v2_afk_out,
    retail.rated_2v2,
    retail.rated_3v3,
    retail.rated_battleground,
    retail.rated_solo_shuffle,
    retail.skirmish,
    retail.wargame_3v3,
    retail.zone_changes,
    retail.beloren_boss_hp,
    retail.raid_holy_priest_angel_death,
]

CLASSIC_TESTS = [
    classic.battleground,
    classic.raid,
    classic.rated_2v2,
    classic.rated_2v2_double,
    classic.rated_3v3,
    classic.rated_3v3_force_stop,
    classic.rated_5v5,
    classic.rated_2v2_extra_units,
    classic.rated_2v2_feign_death,
    classic.mop_challenge_mode,
]

ERA_TESTS = [
    era.raid,
]

PTR_TESTS = [
    # Log data is the same on PTR, unless it changes, but we can't predict that.
    # This just exercises the PTR log path and PTR log handler with the same data as retail.
    retail.rated_2v2,
]

FOREVER_TESTS = [
    forever.raid,
]

RETAIL_TEST_NAMES = [test.NAME for test in RETAIL_TESTS]
CLASSIC_TEST_NAMES = [test.NAME for test in CLASSIC_TESTS]
ERA_TEST_NAMES = [test.NAME for test in ERA_TESTS]
FOREVER_TEST_NAMES = [test.NAME for test in FOREVER_TESTS]
PTR_TEST_NAMES = [test.NAME for test in PTR_TESTS]


def replace_date(line, flavour):
    """Replace the timestamp in a log line with the current local time."""
    line_no_ts = line[line.find("  "):]
    if flavour == "retail":
        # Retail started using the year in TWW.
        date_format = "%#m/%#d/%Y %H:%M:%S.%f"
    else:
        # Pre TWW we don't use the year.
        date_format = "%#m/%#d %H:%M:%S.%f"
    return datetime.datetime.now().strftime(date_format)[:-3] + line_no_ts


def _storage_files(extension, exclude=()):
    """Return storage files with the extension, ignoring excluded paths."""
    return [file for file in glob(f"{STORAGE_PATH}/*.{extension}") if file not in exclude]


def _snapshot(extension):
    return set(_storage_files(extension))


def get_latest_metadata(exclude=()):
    """Read the latest non-excluded metadata file as a dict."""
    files = _storage_files("json", exclude)
    if not files:
        print(f"FAILED: No metadata files found in {STORAGE_PATH}")
        sys.exit(1)
    latest = max(files, key=os.path.getctime)
    with open(latest) as metadata_file:
        return json.load(metadata_file)


def check_output_file(expected, index, exclude=()):
    """Check an output video file name contains a substring."""
    files = _storage_files("mp4", exclude)
    if not files:
        print(f"FAILED: No MP4 files found in {STORAGE_PATH}")
        sys.exit(1)
    files.sort(key=os.path.getctime)
    if index >= len(files) or index < -len(files):
        print(
            f"FAILED: MP4 at index {index} was requested, but only "
            f"{len(files)} MP4 file(s) found in {STORAGE_PATH}"
        )
        sys.exit(1)
    actual = files[index]
    if expected in actual:
        print(f"  MP4 existed as expected: {actual}")
    else:
        print(f"FAILED: MP4 at index {index} did not contain {expected}, was {actual}")
        sys.exit(1)


def check_output(output, exclude=()):
    """Check the latest MP4 files contain the expected substring(s)."""
    if isinstance(output, str):
        check_output_file(output, -1, exclude)
    elif isinstance(output, list):
        for i, contains in enumerate(output):
            check_output_file(contains, -(i + 1), exclude)
    else:
        print("ERROR: check_output called with unexpected type. Must be str or list. Programmer error?")
        sys.exit(1)


def check_boss_count(num, exclude=()):
    """Check there was the correct number of bosses in the Mythic+ run."""
    metadata = get_latest_metadata(exclude)
    bosses = sum(
        1 for entry in metadata["challengeModeTimeline"]
        if entry["segmentType"] == "Boss"
    )
    if bosses == num:
        print("  Boss count as expected")
    else:
        print(f"FAILED: Boss count not as expected, was {bosses} but expected {num}")
        sys.exit(1)


def check_hp(perc: int, exclude=()):
    """Check the boss HP percentage."""
    metadata = get_latest_metadata(exclude)
    if perc == metadata["bossPercent"]:
        print("  Boss HP percentage as expected")
    else:
        print(f"FAILED: Boss HP percentage not as expected, was {metadata['bossPercent']} but expected {perc}")
        sys.exit(1)


def check_deaths(num: int, exclude=()):
    """Check the number of deaths in the run."""
    metadata = get_latest_metadata(exclude)
    if num == len(metadata["deaths"]):
        print("  Death count as expected")
    else:
        print(f"FAILED: Death count not as expected, was {len(metadata['deaths'])} but expected {num}")
        sys.exit(1)


def close_sleep_open(file, sec, path):
    """Close a file handle, sleep, and reopen it in append mode."""
    file.close()
    sleep(sec)
    return open(path, "a", encoding="utf-8")


def get_test_log(flavour):
    """Generate a random test log file path for the given flavour."""
    log_name = f"WoWCombatLog-{random.random()}.txt"
    if flavour == "retail":
        return f"{RETAIL_LOG_PATH}/{log_name}"
    if flavour == "classic":
        return f"{CLASSIC_LOG_PATH}/{log_name}"
    if flavour == "era":
        return f"{ERA_LOG_PATH}/{log_name}"
    if flavour == "ptr":
        return f"{PTR_LOG_PATH}/{log_name}"
    if flavour == "forever":
        return f"{FOREVER_LOG_PATH}/{log_name}"


def get_sample_log_lines(file):
    """Read a file into a list of lines."""
    with open(file, "r", encoding="utf-8") as sample_log:
        return sample_log.readlines()


def get_event(line):
    """Extract the event name from a log line."""
    return line.split("  ")[1].split(",")[0]


def maybe_sleep(line, test, log_file, log_path):
    """Sleep and reopen the log handle when the event has a configured delay."""
    event = get_event(line)
    sleeps = test.SLEEPS
    if event in sleeps:
        delay = sleeps[event]
        print(f"  Sleeping {delay}s on {event}")
        log_file = close_sleep_open(log_file, delay, log_path)
    return log_file


def find_test_by_name(flavour, test_name):
    """Find a test by its name, returning the entire test definition."""
    if flavour == "retail":
        tests = RETAIL_TESTS
    elif flavour == "classic":
        tests = CLASSIC_TESTS
    elif flavour == "era":
        tests = ERA_TESTS
    elif flavour == "ptr":
        tests = PTR_TESTS
    elif flavour == "forever":
        tests = FOREVER_TESTS
    else:
        raise ValueError(f"Unknown flavour: {flavour}")
    for test in tests:
        if test.NAME == test_name:
            return test
    available = ", ".join(test.NAME for test in tests)
    raise ValueError(
        f"Test '{test_name}' is not available for flavour '{flavour}'. "
        f"Available tests: {available}"
    )


def run_test(flavour, test):
    """Run a test."""
    print(f"Running {flavour} test {test.NAME}...")
    known_outputs = _snapshot("mp4")
    known_metadata = _snapshot("json")
    sample_log_lines = get_sample_log_lines(test.LOG)
    log_path = get_test_log(flavour)
    log_file = open(log_path, "w", encoding="utf-8")
    for line in sample_log_lines:
        log_file = maybe_sleep(line, test, log_file, log_path)
        log_file.write(replace_date(line, flavour))
    log_file.close()

    if hasattr(test, "OVERRUN"):
        print(f"  Waiting {test.OVERRUN}s for overrun")
        sleep(test.OVERRUN)
    print("  Waiting 5s for cutting")
    sleep(5)

    if hasattr(test, "OUTPUT"):
        print("  Check video file output")
        check_output(test.OUTPUT, known_outputs)
    if hasattr(test, "BOSSES"):
        print(f"  Check run contains {test.BOSSES} bosses")
        check_boss_count(test.BOSSES, known_metadata)
    if hasattr(test, "HP"):
        print(f"  Check boss HP is {test.HP}%")
        check_hp(test.HP, known_metadata)
    if hasattr(test, "DEATHS"):
        print(f"  Check run contains {test.DEATHS} deaths")
        check_deaths(test.DEATHS, known_metadata)
    print("  PASSED")


def run_retail():
    """Run all the retail tests."""
    for test in RETAIL_TESTS:
        run_test("retail", test)


def run_classic():
    """Run all the classic tests."""
    for test in CLASSIC_TESTS:
        run_test("classic", test)


def run_era():
    """Run all the classic era tests."""
    for test in ERA_TESTS:
        run_test("era", test)


def run_ptr():
    """Run all the retail ptr tests."""
    for test in PTR_TESTS:
        run_test("ptr", test)


def run_forever():
    """Run all the Forever tests."""
    for test in FOREVER_TESTS:
        run_test("forever", test)


def run_all():
    """Run all the tests."""
    run_retail()
    run_classic()
    run_era()
    run_ptr()
    run_forever()


def run_single(flavour, test_name):
    """Run a single test, by test name."""
    run_test(flavour, find_test_by_name(flavour, test_name))


def parse_args(argv=None):
    parser = argparse.ArgumentParser(prog="Warcraft Recorder Tests")
    parser.add_argument("-f", help="flavour", choices=["classic", "retail", "era", "ptr", "forever"])
    parser.add_argument("-t", help="test", choices=RETAIL_TEST_NAMES + CLASSIC_TEST_NAMES + ERA_TEST_NAMES + PTR_TEST_NAMES + FOREVER_TEST_NAMES)
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    if args.t and args.f:
        try:
            test = find_test_by_name(args.f, args.t)
        except ValueError as error:
            print(f"FAILED: {error}")
            return 1
        run_test(args.f, test)
    elif args.t:
        print("Must specify flavour when specifying test")
        return 1
    elif args.f == "retail":
        run_retail()
    elif args.f == "classic":
        run_classic()
    elif args.f == "era":
        run_era()
    elif args.f == "ptr":
        run_ptr()
    elif args.f == "forever":
        run_forever()
    else:
        run_all()
    return 0


if __name__ == "__main__":
    sys.exit(main())

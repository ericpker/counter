"""Run Flutter's full suite, including hosts that forbid loopback sockets."""
import os
from pathlib import Path
import socket


def main():
    os.chdir(Path(__file__).resolve().parents[1])
    command = ['flutter', 'test', '--no-pub']
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            probe.bind(('127.0.0.1', 0))
    except PermissionError:
        # Flutter's multi-engine runner communicates through Dart isolates.
        # Flutter ignores this option when only one test file is present.
        if len(list(Path('test').rglob('*_test.dart'))) < 2:
            raise SystemExit('Loopback denied and fewer than two test files. '
                             'Run flutter test in a shell with loopback access.')
        print('Loopback denied. Running flutter test --experimental-faster-testing.', flush=True)
        command.append('--experimental-faster-testing')
    # Preserve Flutter's exit status. Never retry or filter a failed test.
    os.execvp(command[0], command)


if __name__ == '__main__':
    main()

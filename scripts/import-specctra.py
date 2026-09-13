import sys
import pcbnew


def main():
    if len(sys.argv) != 4:
        raise SystemExit("usage: import-specctra.py <board> <session> <output>")
    board = pcbnew.LoadBoard(sys.argv[1])
    if not pcbnew.ImportSpecctraSES(board, sys.argv[2]):
        raise SystemExit("pcbnew.ImportSpecctraSES returned false")
    board.Save(sys.argv[3])


if __name__ == "__main__":
    main()

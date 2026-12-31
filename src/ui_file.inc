/* ==== UI FILE: BEGIN ==== FF7_SpellExt_UI.ini, optional: what SpellExt adds to the screen. A plain key: enemy_hp_bars; sections:
   [battle_image NAME]. A new UI feature's key goes into load_ui_file. Read at start-up and at "Re-init .ini files", from
   load_game_settings; without the file everything in it is off. A plain key counts wherever it stands, under a section too.
   The mod manager's option for the bars goes before enemy_hp_bars: ui_bars_marker. */
#define UI_FILE_NAME            "FF7_SpellExt_UI.ini"

/* The game file, where these keys stood before they were released: a line that still sets one is skipped, and the first one said. */
static int ui_moved_in, ui_moved_said;      /* under a [battle_image] section of the game file; this reading's line is said */

static void ui_moved_begin(void)
{
    ui_moved_in = ui_moved_said = 0;
}

/* A trimmed line without its comment. 0: not one of ours; else it is to be skipped, 2 the first time (a problem). */
static int ui_moved_line(char *start, char *stop, int line)
{
    char *key_end = start;

    if (*start == '[') {
        ui_moved_in = bi_section_name(start, stop) != NULL;
        if (!ui_moved_in)
            return 0;
    } else {
        while (key_end < stop && *key_end != '=')
            key_end++;
        trim(&start, &key_end);
        if (!word_is(start, key_end, "enemy_hp_bars") && !(ui_moved_in && bi_is_key(start, key_end)))
            return 0;
    }
    if (ui_moved_said)
        return 1;
    ui_moved_said = 1;
    log_line("game file line %d: enemy_hp_bars and [battle_image] have moved to " UI_FILE_NAME ": what this file says about them is not used", line);
    return 2;
}

/* The option of a mod manager for the bars. 7th Heaven cannot change an .ini, so the mod holds two folders, one active for each value of
   the option, each with the marker spellext\enemy_hp_bars.txt (on or off), served at <game>\direct\spellext\ like the battle frame
   factor's. A marker that says on or off decides; none (the mod has no such option, or SpellExt is used without a manager), or one that
   cannot be used: the UI file decides. Read with it, after it. */
#define UI_BARS_MARKER          "direct\\spellext\\enemy_hp_bars.txt"
#define UI_BARS_MARKER_BYTES    64          /* a longer one is not one word */

/* Where a text begins: behind a UTF-8 byte order mark. */
static char *ui_text_start(char *text, DWORD size)
{
    return size >= 3 && (BYTE)text[0] == 0xef && (BYTE)text[1] == 0xbb && (BYTE)text[2] == 0xbf ? text + 3 : text;
}

static void ui_bars_marker(void)
{
    WCHAR path[MAX_PATH + sizeof UI_BARS_MARKER];
    char text[UI_BARS_MARKER_BYTES], *start, *stop;
    const char *problem = NULL;
    DWORD n = GetModuleFileNameW(NULL, path, MAX_PATH), size, got = 0;
    HANDLE file;
    int i;

    if (!n || n >= MAX_PATH)
        return;
    while (n > 0 && path[n - 1] != '\\' && path[n - 1] != '/')
        n--;
    for (i = 0; i < (int)sizeof UI_BARS_MARKER; i++)
        path[n + i] = (BYTE)UI_BARS_MARKER[i];
    file = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, NULL, OPEN_EXISTING, 0, NULL);      /* W: the call 7th Heaven answers */
    if (file == INVALID_HANDLE_VALUE || file == NULL) {
        n = GetLastError();
        if (n != ERROR_ACCESS_DENIED && n != ERROR_SHARING_VIOLATION)
            return;                         /* not there */
        problem = "it cannot be opened";
    } else {
        size = GetFileSize(file, NULL);
        if (size == INVALID_FILE_SIZE || size > sizeof text)
            problem = "it is longer than one word";
        else if (!ReadFile(file, text, size, &got, NULL) || got != size)
            problem = "it cannot be read";
        CloseHandle(file);
    }
    if (!problem) {
        for (i = 0; i < (int)size; i++)
            if (text[i] == '\n')
                text[i] = ' ';              /* trim leaves a line's end */
        start = ui_text_start(text, size);
        stop = text + size;
        trim(&start, &stop);
        if (word_is(start, stop, "on") || word_is(start, stop, "off")) {
            ehb_on = word_is(start, stop, "on");
            log_line("enemy HP bars: %s by the mod's option (<game>\\" UI_BARS_MARKER "); enemy_hp_bars in " UI_FILE_NAME " does not count", ehb_on ? "on" : "off");
            return;
        }
        problem = start == stop ? "it is empty" : "it says neither on nor off";
    }
    log_line("enemy HP bars: the mod's option (<game>\\" UI_BARS_MARKER ") is not used: %s; " UI_FILE_NAME " decides: %s", problem, ehb_on ? "on" : "off");
}

static void load_ui_file(void)
{
    char *text, *line, *end, *file_end;
    const char *fault = "";
    DWORD size = 0;
    int line_number = 0, problems = 0, answer, unknown = 0;     /* unknown: under a section nobody knows */

    ehb_on = 0;
    bi_keys_begin();
    text = read_whole_file(UI_FILE_NAME, &size);
    if (!text) {
        bi_keys_end();
        ui_bars_marker();
        return;
    }
    file_end = text + size;
    for (line = ui_text_start(text, size); line < file_end; line = end + 1) {
        char *start = line, *stop, *equals, *key_end, *value;

        for (end = line; end < file_end && *end != '\n'; end++)
            ;
        line_number++;
        for (stop = start; stop < end; stop++)
            if ((*stop == ';' || *stop == '#') && (stop == start || is_space(stop[-1])))
                break;
        trim(&start, &stop);
        if (start == stop)
            continue;
        if (*start == '[') {
            answer = bi_section(start, stop, line_number);
            unknown = !answer;
            if (unknown)
                log_line("UI file line %d: unknown section (this file has [battle_image NAME]): its lines are not used", line_number);
            problems += answer != 1;
            continue;
        }
        for (equals = start; equals < stop && *equals != '='; equals++)
            ;
        key_end = equals;
        value = equals < stop ? equals + 1 : stop;
        trim(&start, &key_end);
        trim(&value, &stop);
        answer = bi_key_line(start, key_end, value, stop, &fault);
        if (!answer)
            answer = ehb_key_line(start, key_end, value, stop, &fault);
        if (answer < 0)
            log_line("UI file line %d: %s", line_number, fault);
        else if (!answer && !unknown)
            log_line("UI file line %d: unknown key", line_number);
        problems += answer < 0 || (!answer && !unknown);
    }
    VirtualFree(text, 0, MEM_RELEASE);
    log_line("UI file: enemy_hp_bars = %s, %d [battle_image] section(s) (%d line(s) with problems)", ehb_on ? "on" : "off", bi_count, problems);
    bi_keys_end();
    ui_bars_marker();
}
/* ==== UI FILE: END ==== */

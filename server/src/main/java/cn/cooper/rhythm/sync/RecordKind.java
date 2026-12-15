package cn.cooper.rhythm.sync;

public enum RecordKind {
    RUN, SLEEP;

    public String jsonValue() {
        return name().toLowerCase();
    }

    public static RecordKind parse(String value) {
        if ("run".equalsIgnoreCase(value)) return RUN;
        if ("sleep".equalsIgnoreCase(value)) return SLEEP;
        throw new IllegalArgumentException("Unsupported record kind");
    }
}

package dev.noahheller.pidokuengine.utils;

public final class MathUtils {

    private MathUtils() {
    }

    /** Whether {@code n} is a square number. */
    public static boolean hasPerfectRoot(int n) {
        long sqrtN = (long) Math.sqrt(n);
        return (sqrtN * sqrtN) == n;
    }
}

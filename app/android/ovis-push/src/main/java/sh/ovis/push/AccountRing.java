package sh.ovis.push;

/**
 * A ring of the account's doorbell tapped since the shell last asked (OvisPushPlugin.takeRing), in
 * memory only: MainActivity marks it when its tap arrives, and the shell's page takes it once
 * (src/lib/account/doorbell.ts).
 */
public final class AccountRing {
    private static boolean tapped;

    private AccountRing() {}

    public static synchronized void tap() {
        tapped = true;
    }

    static synchronized boolean take() {
        boolean was = tapped;
        tapped = false;
        return was;
    }
}

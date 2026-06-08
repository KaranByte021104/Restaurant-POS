import { usePreferences } from "../hooks/usePreferences";
/**
 * Empty component to mount the usePreferences hook inside the SocketProvider.
 * This ensures real-time settings sync (promos, charges, taxes) is active app-wide.
 */
export function PreferencesSocketSync() {
    usePreferences();
    return null;
}

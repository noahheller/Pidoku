package dev.noahheller.pidoku.pidokuapi.player;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;

import java.time.Instant;

/**
 * One Firebase account (table {@code players}, created in V3). Rows are inserted by
 * {@link PlayerRepository#insertIfAbsent}, never through JPA; afterward JPA only changes the
 * display name, the profile and history visibility, and when they signed in with Google. Supporter status is only ever written by
 * SupporterService.
 */
@Getter
@Entity
@Table(name = "players")
public class Player {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** The Firebase uid: the {@code sub} claim of the player's ID token. */
    @Column(name = "firebase_uid", nullable = false, updatable = false, unique = true, length = 128)
    private String firebaseUid;

    /** Null until the player picks one. Already checked by {@link DisplayName} when set. */
    @Column(name = "display_name", length = 40)
    private String displayName;

    /**
     * What friends type in (or open as {@code /f/{code}}) to add this player. Null until first
     * asked for; assigned once by {@link PlayerRepository#assignFriendCode} and never changed.
     */
    @Column(name = "friend_code", insertable = false, updatable = false, unique = true, length = 8)
    private String friendCode;

    /** Who can see the player's profile, by {@link ProfileVisibility#id()}; 'friends' until changed (V11). */
    @Getter(AccessLevel.NONE)
    @Column(name = "profile_visibility", nullable = false, insertable = false, length = 10)
    private String profileVisibility;

    /**
     * Who can see the player's puzzle history on their profile, by {@link ProfileVisibility#id()};
     * 'friends' until changed (V14).
     */
    @Getter(AccessLevel.NONE)
    @Column(name = "history_visibility", nullable = false, insertable = false, length = 10)
    private String historyVisibility;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private Instant createdAt;

    /** When they first supported Pidoku on Ko-fi; null if they haven't (V13). Set by SupporterService. */
    @Column(name = "supporter_since", insertable = false, updatable = false)
    private Instant supporterSince;

    /** When their supporter badge ends; null for good (one-off tips). For memberships later. */
    @Column(name = "supporter_until", insertable = false, updatable = false)
    private Instant supporterUntil;

    /**
     * When the API first saw them signed in with Google (V21); null while they've only played
     * anonymously. Only players with one are ranked on leaderboards. Set by PlayerService.
     */
    @Column(name = "google_at")
    private Instant googleAt;

    /** For JPA. */
    protected Player() {
    }

    /** Whether they've signed in with Google, which leaderboards need to rank them. */
    public boolean isGoogle() {
        return googleAt != null;
    }

    /** Records that they're signed in with Google, if it isn't recorded yet. */
    void markGoogle(Instant now) {
        if (googleAt == null) {
            googleAt = now;
        }
    }

    /** Whether they have a supporter badge at {@code now}. {@link #isSupporterSql} is the same check in SQL. */
    public boolean isSupporter(Instant now) {
        return supporterSince != null && (supporterUntil == null || supporterUntil.isAfter(now));
    }

    /** {@link #isSupporter} as a condition on the {@code players} row {@code alias}. The query needs a {@code :now}. */
    public static String isSupporterSql(String alias) {
        return "(%1$s.supporter_since IS NOT NULL AND (%1$s.supporter_until IS NULL OR %1$s.supporter_until > :now))"
                .formatted(alias);
    }

    public void rename(DisplayName displayName) {
        this.displayName = displayName.value();
    }

    public ProfileVisibility getProfileVisibility() {
        return ProfileVisibility.fromId(profileVisibility);
    }

    public void setProfileVisibility(ProfileVisibility visibility) {
        this.profileVisibility = visibility.id();
    }

    public ProfileVisibility getHistoryVisibility() {
        return ProfileVisibility.fromId(historyVisibility);
    }

    public void setHistoryVisibility(ProfileVisibility visibility) {
        this.historyVisibility = visibility.id();
    }
}

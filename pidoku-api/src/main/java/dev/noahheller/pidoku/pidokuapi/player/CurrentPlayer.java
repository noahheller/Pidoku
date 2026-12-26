package dev.noahheller.pidoku.pidokuapi.player;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * On a controller's {@link Player} parameter: the player making the request, created if it's their
 * first (see {@link PlayerService#forToken}). Only for endpoints that need a token.
 *
 * <p>Put it last. Spring works the parameters out in order, so a request refused for one of the others
 * creates no player. Two kinds of check come after all of them: constraints directly on a parameter
 * ({@code @Size List<...>}) and the controller method's own. An endpoint with either calls
 * {@link PlayerService#forToken} itself.
 */
@Documented
@Target(ElementType.PARAMETER)
@Retention(RetentionPolicy.RUNTIME)
public @interface CurrentPlayer {
}

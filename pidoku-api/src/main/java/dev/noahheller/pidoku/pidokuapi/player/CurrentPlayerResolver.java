package dev.noahheller.pidoku.pidokuapi.player;

import org.springframework.core.MethodParameter;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

/** Fills in {@link CurrentPlayer} parameters from the request's verified token. */
@Component
class CurrentPlayerResolver implements HandlerMethodArgumentResolver {

    private final PlayerService playerService;

    CurrentPlayerResolver(PlayerService playerService) {
        this.playerService = playerService;
    }

    @Override
    public boolean supportsParameter(MethodParameter parameter) {
        return parameter.hasParameterAnnotation(CurrentPlayer.class);
    }

    @Override
    public Player resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer,
                                  NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof Jwt token) {
            return playerService.forToken(token);
        }
        throw new IllegalStateException("@CurrentPlayer needs a token, so SecurityConfig has to require one for "
                + parameter.getExecutable());
    }
}

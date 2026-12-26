package dev.noahheller.pidoku.pidokuapi.player;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.List;

/** Makes {@link CurrentPlayer} work in the controllers. Here because {@code config} can't use this package. */
@Configuration(proxyBeanMethods = false)
class CurrentPlayerConfig implements WebMvcConfigurer {

    private final CurrentPlayerResolver resolver;

    CurrentPlayerConfig(CurrentPlayerResolver resolver) {
        this.resolver = resolver;
    }

    @Override
    public void addArgumentResolvers(List<HandlerMethodArgumentResolver> resolvers) {
        resolvers.add(resolver);
    }
}

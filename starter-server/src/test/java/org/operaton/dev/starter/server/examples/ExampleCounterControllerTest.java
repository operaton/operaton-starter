package org.operaton.dev.starter.server.examples;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.operaton.dev.starter.server.examples.api.ExampleCounterController;
import org.operaton.dev.starter.server.examples.counters.ExampleCounterService;
import org.operaton.dev.starter.server.model.Example;
import org.operaton.dev.starter.server.model.ExampleCounter;
import org.operaton.dev.starter.server.model.ExampleCounters;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ExampleCounterControllerTest {

    private ExampleRegistry registry;
    private ExampleCounterService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        registry = new ExampleRegistry();
        registry.swap(ExampleSnapshot.of(List.of(new ExampleSnapshot.SourceState("o/r@main", "success",
                List.of(new Example().id("ex")), "sha", "now"))));
        service = mock(ExampleCounterService.class);
        when(service.isEnabled()).thenReturn(true);
        mvc = MockMvcBuilders.standaloneSetup(new ExampleCounterController(registry, service)).build();
    }

    @Test
    void counters_json_shape() throws Exception {
        Map<String, ExampleCounter> map = new LinkedHashMap<>();
        map.put("o/r/ex", new ExampleCounter(2L, 5L));
        when(service.snapshot()).thenReturn(new ExampleCounters(true, map));
        mvc.perform(get("/api/v1/examples/counters"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(true))
                .andExpect(jsonPath("$.counters['o/r/ex'].likes").value(2))
                .andExpect(jsonPath("$.counters['o/r/ex'].downloads").value(5));
    }

    @Test
    void like_returns_202_and_records() throws Exception {
        mvc.perform(post("/api/v1/examples/o/r/ex/like").header("X-Starter-Client", "web").with(r -> { r.setRemoteAddr("9.9.9.9"); return r; }))
                .andExpect(status().isAccepted());
        verify(service).recordLike("o/r/ex", "9.9.9.9");
    }

    @Test
    void install_returns_202() throws Exception {
        mvc.perform(post("/api/v1/examples/o/r/ex/install").header("X-Starter-Client", "web").with(r -> { r.setRemoteAddr("8.8.8.8"); return r; })).andExpect(status().isAccepted());
        verify(service).recordInstall("o/r/ex", "8.8.8.8");
    }

    @Test
    void unknown_entry_returns_404() throws Exception {
        mvc.perform(post("/api/v1/examples/o/r/nope/like").header("X-Starter-Client", "web")).andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/examples/o/r/nope/install").header("X-Starter-Client", "web")).andExpect(status().isNotFound());
        verify(service, never()).recordLike(any(), any());
    }

    @Test
    void missing_or_blank_client_header_returns_400() throws Exception {
        mvc.perform(post("/api/v1/examples/o/r/ex/like")).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/examples/o/r/ex/install").header("X-Starter-Client", " "))
                .andExpect(status().isBadRequest());
        verify(service, never()).recordLike(any(), any());
        verify(service, never()).recordInstall(any(), any());
    }

    @Test
    void repo_prefix_does_not_match_longer_repo() throws Exception {
        mvc.perform(post("/api/v1/examples/o/re/ex/like").header("X-Starter-Client", "web"))
                .andExpect(status().isNotFound());
    }

    @Test
    void disabled_returns_503() throws Exception {
        when(service.isEnabled()).thenReturn(false);
        mvc.perform(post("/api/v1/examples/o/r/ex/like").header("X-Starter-Client", "web"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.detail").value("Counting is switched off on this instance"));
        mvc.perform(post("/api/v1/examples/o/r/ex/install").header("X-Starter-Client", "web").with(r -> { r.setRemoteAddr("8.8.8.8"); return r; })).andExpect(status().isServiceUnavailable());
    }

    @Test
    void unlike_returns_202_and_records() throws Exception {
        mvc.perform(post("/api/v1/examples/o/r/ex/unlike").header("X-Starter-Client", "web").with(r -> { r.setRemoteAddr("9.9.9.9"); return r; }))
                .andExpect(status().isAccepted());
        verify(service).recordUnlike("o/r/ex", "9.9.9.9");
    }

    @Test
    void unlike_without_client_header_returns_400() throws Exception {
        mvc.perform(post("/api/v1/examples/o/r/ex/unlike")).andExpect(status().isBadRequest());
        verify(service, never()).recordUnlike(any(), any());
    }

    @Test
    void unlike_unknown_entry_returns_404() throws Exception {
        mvc.perform(post("/api/v1/examples/o/r/nope/unlike").header("X-Starter-Client", "web")).andExpect(status().isNotFound());
        verify(service, never()).recordUnlike(any(), any());
    }

    @Test
    void unlike_disabled_returns_503() throws Exception {
        when(service.isEnabled()).thenReturn(false);
        mvc.perform(post("/api/v1/examples/o/r/ex/unlike").header("X-Starter-Client", "web"))
                .andExpect(status().isServiceUnavailable());
    }
}

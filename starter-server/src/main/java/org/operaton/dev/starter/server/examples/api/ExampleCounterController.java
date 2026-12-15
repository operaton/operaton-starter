package org.operaton.dev.starter.server.examples.api;

import jakarta.servlet.http.HttpServletRequest;
import org.operaton.dev.starter.server.config.ClientAddress;
import org.operaton.dev.starter.server.examples.ExampleRegistry;
import org.operaton.dev.starter.server.examples.ExampleSnapshot;
import org.operaton.dev.starter.server.examples.counters.CounterKeys;
import org.operaton.dev.starter.server.examples.counters.ExampleCounterService;
import org.operaton.dev.starter.server.model.ExampleCounters;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Like/download counters for examples: GET counters, POST like, POST unlike, POST install. */
@RestController
@RequestMapping("/api/v1/examples")
public class ExampleCounterController {

    static final String CLIENT_HEADER = "X-Starter-Client";

    private final ExampleRegistry exampleRegistry;
    private final ExampleCounterService counterService;

    public ExampleCounterController(ExampleRegistry exampleRegistry, ExampleCounterService counterService) {
        this.exampleRegistry = exampleRegistry;
        this.counterService = counterService;
    }

    @GetMapping("/counters")
    public ResponseEntity<ExampleCounters> counters() {
        return ResponseEntity.ok(counterService.snapshot());
    }

    @PostMapping("/{owner}/{repo}/{exampleId}/like")
    public ResponseEntity<?> like(@PathVariable String owner, @PathVariable String repo,
                                  @PathVariable String exampleId, HttpServletRequest request) {
        return record(owner, repo, exampleId, request, entry ->
                counterService.recordLike(entry, ClientAddress.resolve(request)));
    }

    @PostMapping("/{owner}/{repo}/{exampleId}/unlike")
    public ResponseEntity<?> unlike(@PathVariable String owner, @PathVariable String repo,
                                    @PathVariable String exampleId, HttpServletRequest request) {
        return record(owner, repo, exampleId, request, entry ->
                counterService.recordUnlike(entry, ClientAddress.resolve(request)));
    }

    @PostMapping("/{owner}/{repo}/{exampleId}/install")
    public ResponseEntity<?> install(@PathVariable String owner, @PathVariable String repo,
                                     @PathVariable String exampleId, HttpServletRequest request) {
        return record(owner, repo, exampleId, request, entry ->
                counterService.recordInstall(entry, ClientAddress.resolve(request)));
    }

    private ResponseEntity<?> record(String owner, String repo, String exampleId, HttpServletRequest request,
                                     java.util.function.Consumer<String> action) {
        String client = request.getHeader(CLIENT_HEADER);
        if (client == null || client.isBlank()) {
            ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.BAD_REQUEST);
            problem.setTitle("Missing client header");
            problem.setDetail("Header " + CLIENT_HEADER + " is required on this endpoint");
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(problem);
        }
        if (!counterService.isEnabled()) {
            ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.SERVICE_UNAVAILABLE);
            problem.setTitle("Counting is switched off");
            problem.setDetail("Counting is switched off on this instance");
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(problem);
        }
        ExampleSnapshot.Match match = exampleRegistry.snapshot().find(owner, repo, exampleId).orElse(null);
        if (match == null) {
            ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.NOT_FOUND);
            problem.setTitle("Example not found");
            problem.setDetail(String.format("Example %s not found in repository %s/%s", exampleId, owner, repo));
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(problem);
        }
        action.accept(CounterKeys.entryKey(match.owner(), match.repo(), match.example().getId()));
        return ResponseEntity.accepted().build();
    }
}

@import org.operaton.dev.starter.templates.model.ProjectConfig
@param ProjectConfig config
spring.application.name=${config.projectName()}
server.port=${config.serverPort()}

# H2 in-memory datasource — replace with a persistent DB for production
spring.datasource.url=jdbc:h2:mem:operaton;DB_CLOSE_DELAY=-1
spring.datasource.driver-class-name=org.h2.Driver
spring.datasource.username=sa
spring.datasource.password=

# Operaton configuration
operaton.bpm.auto-deployment-enabled=true

# Demo admin login for Cockpit/Tasklist (http://localhost:${config.serverPort()}/operaton) — change before production
operaton.bpm.admin-user.id=admin
operaton.bpm.admin-user.password=admin
operaton.bpm.admin-user.firstName=Admin

operaton.bpm.filter.create=All Tasks

# CI pipeline

Merge requests that touch application paths run the native, backend and browser
suites. A README under `apps/`, `pi/` or `simulator/` also matches these rules.
Other changes get a short `ci:unchanged` check. When documentation inputs change
on the default branch, Pages fetches the documentation submodule and runs
`mkdocs build --strict`. See `.gitlab-ci.yml` at the repository root for the
path lists and job dependencies in your checkout.

## What runs on a merge request

| Job | What it verifies or produces |
| --- | --- |
| `ci:packages`, `ci:sdk`, `ci:environment` | Prepare the system packages, Gazebo/SLAM SDK, native and browser images. Downstream jobs use the published AMD64 image digests. |
| `native:build` | Compile the runtime and native tests once. Package the executables, world and CTest manifests for the test jobs. |
| `web:typecheck`, `web:test` | Run TypeScript and web unit checks. Produce the SPA that the browser tests and web image use. |
| `native:test` | Run physics and lifecycle cases in one job and the remaining cases in another. The physics job also runs the CI contract tests. Each job has two CTest workers. |
| `backend:test` | Split collected pytest cases between two jobs by recorded duration. Each has two workers. |
| `web:e2e` | Run all browser cases on the default profile. Run simulator cases on the wide profile. Each profile has a motion job and a job for the remaining cases. |

Each browser job owns one Gazebo world, backend and Playwright worker. Fixture-only
browser cases supply their own robot data and run once. GitLab keeps JUnit
results, failed-browser screenshots and traces for one week.

## Diagnose a failure

- **A job fails before its first command.** Check the image pull in the runner
  log. An `unknown blob` error can mean the registry still serves the image
  manifest but has lost a layer. Give the registry maintainer the failing image
  digest and job link. Dependency tags in use by active pipelines need to be
  retained with their layers.
- **A job cannot find its prepared image.** It needs the matching
  `ci:environment` job directly. GitLab supplies the image digest through that
  job's dotenv artifact before the runner expands `image`. A dependency on an
  intermediate build job does not forward the digest. [GitLab dotenv variables](https://docs.gitlab.com/ci/variables/dotenv_variables/)
- **A build misses its cache.** Native and web archives live in the generic
  package registry. The key covers source/configuration, build recipe,
  dependency image, architecture and checkout path. A miss rebuilds, a corrupt
  download fails the job, and a failed upload leaves the current artifact usable.
  Tests run after a hit. Change `CI_BUILD_WORKERS` to tune cold native compilation
  (default two workers).
- **A motion or heartbeat test times out.** Check the browser trace, simulator
  state and host load. Native and browser CI runs request 4× pacing through
  `ROBO_TWIN_SIM_SPEED`. Set it to `1` to reproduce at real time. Accelerated
  pacing changes the interval between physics updates. The control watchdog
  still measures elapsed wall time.

## Runners and releases

Dependency jobs use runners tagged `amd64-docker`. They share the
`ci-environment` lock across pipelines. A cold build uses a disposable BuildKit
container with three CPUs and 5 GiB of memory. The package, SDK and native
phases publish separately so a later pipeline can reuse completed work.
The browser image copies the native SDK and adds Playwright and the locked npm
dependencies. Update `ci/Dockerfile` or the dependency installer to refresh
system packages.

| Runner | Role and configuration |
| --- | --- |
| Talos | Two dependency-preparation slots. Manager configuration is `/srv/gitlab-runner-robo-ci-amd64/config/config.toml`. |
| Daedalus | Four slots for `amd64-docker` and `hva` jobs. Runner `daedalus-robo-ci-amd64` uses the `gitlab-runner-robo-ci-amd64-config` Docker volume. Jobs stop if the desktop shuts down. |
| RoboForge | One server-image or preview job at a time. Runner configuration is `/etc/gitlab-runner/config.toml`. |
| HvA shared runners | Run regression jobs tagged `hva`. Each browser worker uses an isolated Gazebo partition. |

RoboForge packages AMD64 server images. The simulator image imports the prepared
native SDK and builds `robot_runtime`. The physical Pi builds its ARM runtime
from `pi/`. Image builds share the `roboforge-image-builds` lock. MR preview
images use commit SHA tags and build alongside tests. Deployment waits for the
typecheck and all three test suites. Start a preview manually once. Later
successful pipelines update it automatically. [Preview deployment](preview.md)

## Measure pipeline time

Compare `finished_at - created_at` to include the time developers spend waiting.
Compare cold builds and warm-cache runs separately, then check job execution
times and queue waits. Runner capacity and the number of test jobs both affect
elapsed time. The runner manager's `concurrent` and per-runner `limit`
control how many jobs can start together. [Runner configuration](https://docs.gitlab.com/runner/configuration/advanced-configuration/)
and [historical pipeline measurements](https://gitlab.fdmci.hva.nl/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/-/blob/fdc01dc91932254e735b4cdef2bbb68bf1eed20b/docs/deployment/ci.md#pipeline-timings)

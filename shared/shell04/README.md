# CORTEX local integration review

From <local-workspace>/CortexShell20 in PowerShell, run

    ..\wildfire16-review\.git\wf312\Scripts\python.exe shared/shell04/serve.py

Open http://127.0.0.1:8044/platform/projects in a browser on that computer. Keep the terminal open. Stop with Ctrl+C. Loopback only. The review uses Node 24 on PATH and the existing wildfire Python environment. No additional downloads. P02 uses its local 2D locator, with the 2024-08-01 to 03 fixture. Choose Load observations. P01 uses its observations controller with a 2D India grid. No Cesium, satellite calls, or real terrain in the menu. P03 and P04 use the existing perspective maps.

The preview mounts before the legacy dashboard catchall. Legacy pages retain their original behavior, including potential external imagery outside this offline menu. The shell's allowlisted fixture bridge launches a separate Node process per request for local review. Do not expose this server publicly. Templates depend on the pinned source strings in gateway.py. Retest on any module update.

## Authentication and data boundaries

Only synthetic pages are registered. No hosted route, sign-in form or Supabase connection is enabled. The shared bindSession helper is tested separately using an isolated EventTarget. It takes one existing Supabase auth subscription per document, publishes only expiry and identity revision and aborts the old scope on identity change, logout and expiry. A synthetic document ignores session events. Never switch transport on a request error.

Before hosting, wire the subscription after the active module is ready in a separate protected entry, remove preview flags and fixture endpoints, use one user-scoped backend project and verify nonanonymous sessions server-side on every request. Integrate P01's observation client with this same lifecycle and test renewal without resetting selection. Require identityVersion and expiresAtMs. Test real sign-out and expired responses before enabling hosted routes. No live or historical validation here.

## Shell20 incremental review

20 local synthetic routes. Accepted Shell16 SHA256 B21DF150E67F64FA6C3D8CE1BA16BF04F9F7F4E77007F190CD56B88C4A199AC8. Shell20.patch applies to isolated baseline 22c77f69d2cf5344ff1abd31287a5f7365c38c30 tree 85c5bc3e6a66a603fc12e4671ec0705d7e1a8444 only.

P17 daily GHI only. P18 relative line of sight only. P19 sampled biomass only. P20 fictional classification changes only. Tests exercised local map and table rendering, pagehide for P05 to P20, and isolated session metadata. Hosted sign-in, provider data and real terrain remain separate gates. Earlier sections are historical.

Verified patch inputs
- Solar32 cf643fdeb364fd631546e7e904cdf20817009d6401f1151fac825fa0b64df406
- Subsidence33 42fa0f2c82ebd249bdb4999a1b3e17ae7f067f3dc9ab11a77c809d9051a37a69
- Forest34 8711467b262b6db7110b6f3d64b2eb27e2ab261c32998b9c48709a5dac8da54b
- Growth35 5ada32ec94d0a13d294f0e51cf9e60a54e765ebd95c2ffb30f65ee3dac617540

## Shell16 baseline history

16 local links and 4 pending. Accepted Shell12 SHA256 262EAA1799A2FF75985CEC7AE6519722B777643906913028260EE2B4A6158268.
Apply Shell16.patch only to the isolated baseline 512f018328413c02b6c1d2af59b60cc1f6de6b18 tree f0847fbe5ecd0a96766568f5abc2058d07964e13.

Synthetic only. Glacier uses discrete tracks with no volume or forecast. Reef shows thermal context without a bleaching assessment. Dust uses column AOD without estimating surface PM or trajectories. Ocean shows fixture anomalies without sea level or flood inference. Direct pagehide tests cover 05 through 16. Identity and expiry use a separate isolated test. Legacy routing smoke only. Node and browser commands below were run for this slice. The Python exporter command is retained from Shell08.

Recorded PR heads and verified local SHA256. Each patch was checked against its reviewed five-file index.
- Glacier28 90a83ffdbfe2570b0e3d324546fca00482181d53 0c086f17be4d68f7a484f10c530cde58e5398773bd6ef104a44a60cd955c4ad9
- Reef29 fd6e562695747324de87091c542d9dfc69c30eb9 0ed20bb97970f113aad5f85b183e663c556eb5857eb157e78f716a083f30d690
- Dust30 418f2c65602dad714e00e3cddd52610553fca880 691651ce57bfcdc1bfa8663fbf40bfe7fc3e04f8a907fdf1bf6a3bffa63902cf
- Ocean31 1bb4145fdc01576dab2e1198eb262784fc19a02d 65e18f5a2fed76fd10236d5d996c93f3588da5c31c40fba9648b399971163855

## Shell12 baseline history

Twelve local menu links and eight pending. Accepted Shell08 SHA256 6A32B72324CF99AE36C131E6AA01FEF5D64074A191A9CC7CD3DEE8452B58407C.
New isolated baseline 4569abe438a764c3a949956cedf8910228276e98 tree b3842410d5ea6fb6dababd28f2e860237b3ede51. Apply Shell12.patch only on that tree. Main and prior reviews are unchanged.

The four additional routes use local synthetic handlers. P09 has 90 triangles for 45 of 49 tiles and makes no hazard assessment. P10 shows six fictional empty rack channels only. P11 displays a fictional column contrast with no source attribution or emissions estimate. P12 has 24 water tile choices and paired March chlorophyll and SST means with 19 shared tiles. No ecological inference. Pagehide tests cover P05 through P12. The isolated session test does not connect a real identity provider. Legacy checks cover route compatibility only.

Input provenance, recorded PR head and SHA256. Local five-blob indexes checked for patch compatibility, no remote lookup.

- Landslide24 6a0fe4e2015b0f537b14eb9c6d3468b93a59391e 0ef422437e329ca3b39437d986a3deee55639b92fabdf82b94438f0a8d336d57
- Telemetry25 0e2879a68065006f063a12de7b77a242a48e4937 20719776dc58423c20207639a42ad6c9afc94cc280813e5b8438e52b19106cda
- Methane26 880f355ec6a300f57e7c1ac9d5738e90254748d4 2c482ef0e2162eb050f29fc85e5aa85afc8c2b2383f72e8c60ce622f85eb13a5
- Marine27 ac12597a6500fefc1040da8fcc2c6fbe59faa91d 8142b773d80aed4ff83ff392c9e691baa0c2531156d818b9982a43aabe51e734

## Shell08 baseline history

Accepted Shell04 patch 080FA65DCC15876E211871B9E528E61B21AE665707DC687039B1AEB3BBD006ED applied to local main below. Local baseline commit 3fb181611822af4e5dca158bfe526891b93d9c56, tree 170a62efb0ce1bca2af59530dadd94186acb8f44. Shell08.patch is incremental against this tree only. Launch command above. The review server stops when the terminal closes.

At Shell08 there were eight links and twelve pending entries. Each page has its own document. The isolated session test exercises identity changes, abort, expiry and logout with nonsecret metadata. Offline pages deliberately ignore session events. No hosted auth was exercised. P05–08 direct routes also test pagehide clearing. The synthetic P01 503 is deliberately injected.

- P05 exported Nagpur fixture cells only. No full grid coverage or air-temperature inference. Bundle SHA256 3D87D7F688BB9EAA314143E556B3774DDDFF01734560143B3D00E43734E7667D.
- P06 dimensionless column AOD and separate hourly PM2.5.
- P07 geometric orbit sample only, no ephemeris. Legacy React, JPL and FastAPI paths are untouched. Compared shell prefix with cached 07e07db FastAPI /api/v1 routes. No runtime regression of that separate stack.
- P08 synthetic water extent only. The local baseline contained only README.md here. External merge afaaccc498916d288c288b69350d9a694c8b3021 was absent locally. Do not replay this integration patch on current main. Compare its P08 files with the existing merged source and port just the reviewed delta after reconciliation.

Reviewed input SHA256 and recorded head. Original isolated indexes passed cached application checks, work copies passed reverse checks. PR hashes rely on the prior verified index records, no new remote lookup.
- UrbanHeat20 247bc6da2ef80a65d96c1e840513355ae22e6cd3 2671EE2BB6151FACED245B4047B3E741418C04C5FA82763DD6DE93B28D8A70A3
- AirQuality21 76df7391b8c5167bd71554ecf982f69064cf3fcd 7286088BA4621E06F60C128E683F941A778FB973EAD9FA1D5A04D400F390CB5B
- NEO22 db9f019d81f7dd62d80a8fabc1e6233c5b74627b 443615A903E3439B134D724CDF3892ED671B703A7BC2C3D52B967415664096BE
- Water23 a1f62489f15159f2bb67e639120a22186512f48a 3C010015C4BAB335F6CCED91E77FA394CFA32D2B44335F8D016B80636218988F

## Reproduce

    $env:HEAT_BUNDLE='shared/shell04/heat.json';node --test projects/01-wildfire/tests/*.mjs projects/01-wildfire/tests/*.cjs projects/0[23456]-*/tests/*.test.mjs projects/07-neo/orbit-demo/orbit.test.mjs projects/08-water/demo/water.test.mjs projects/09-landslide/demo/*.test.mjs projects/10-space-life-science/telemetry-demo/*.test.mjs projects/11-methane/demo/*.test.mjs projects/12-marine-ecosystem/demo/*.test.mjs projects/1[3456]-*/demo/*.test.mjs projects/1[789]-*/demo/*.test.mjs projects/20-urban-growth/demo/*.test.mjs | Tee-Object Shell20-node.txt | Select-Object -Last 10
    $env:PYTHONPATH='projects/05-urban-heat/src';$env:PYTEST_DISABLE_PLUGIN_AUTOLOAD='1';..\wildfire16-review\.git\wf312\Scripts\python.exe -B -m pytest -o addopts= -p no:cacheprovider -q projects/05-urban-heat/tests/test_offline_export.py | Tee-Object Shell08-export.txt
    node -e "require('child_process').execFileSync('../wildfire16-review/.git/wf312/Scripts/python.exe',['-B','-u','shared/shell04/check.py'],{stdio:'inherit',env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,TEMP:process.env.TEMP,PYTHONPATH:'projects/01-wildfire/src;../methane26-review/.git/browser'}})"

## Provenance

Local main 44a62cb673f52bb1c9d85d1cba503c66f9c1702a. The local cached origin/main is newer. Reconcile against current main separately. Registry reads the local main diagrams index. Existing main project documentation retained. P02–04 patched README files are named REVIEW.md. All four patch files matched their archived copies and passed git apply --check on the scoped sources. All heads descend from local main. The connector verified P02–04 index blobs (8, 7, 6).

- Wildfire16 e8f862a7b62b98c6090747269da1a4c9116ac0d9 SHA256 6D4B400293AF40A2BB4167D35FFB27A1D9C67B20F9532F933CC3338B5376D9A6
- Agriculture17 45e584a9f4bb35358677fc04bb59088d511845ed SHA256 F11074E532C14513F7B0799546CCD4FD3225F272E09838CF3542515A0F9E2137
- Flood18 e6ce368fefb0b4debc15343f8218ae59654653f3 SHA256 BDFED536F48BCFF59C30E4DD06B52FD6F1343ADB9EED439B5E747DC70A131C7D
- Coastal19 87c267abcca650e32f05183392ed8d9e35782a05 SHA256 48D808E58291B50F444273C51A4513B73A1F04FBC6D62AE1F36CD8B38AEC8186

Separate and excluded. <local-workspace>/CORTEX-P01-Terrain-02\P01-terrain.patch SHA256 BB89FBF9A940B0C598B9B630CCA5A0F517F6C6F73B0125A96A2F5A6E5363F46B passed application check only. Desktop\CORTEX-Terrain-Offline.html SHA256 27A839F049C76902DAC8713DBF4FC489D4EC54C28B6119262360F1D3131041A5. Runtime compatibility remains unverified.

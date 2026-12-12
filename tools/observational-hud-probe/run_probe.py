"""Production-mapping operator/HUD check, using only an isolated fake BODY socket."""
from pathlib import Path
import json,shutil,subprocess,time,sys
root=Path(__file__).resolve().parents[2]
workspace=root.parent
run=Path('/private/tmp/andy-observation-hud-validation/client');run.mkdir(parents=True,exist_ok=True)
(run.parent/'ranking-fixture').unlink(missing_ok=True)
(run/'mods').mkdir(exist_ok=True);(run/'config').mkdir(exist_ok=True)
profile=Path.home()/'Library/Application Support/minecraft1211'
shutil.copy2(profile/'options.txt',run/'options.txt')
(run/'config/andy-native-body.json').write_text(json.dumps({'role':'OPERATOR','socket_path':str(run.parent/'probe.sock'),'show_motor_hud':True,'show_concept_hud':True}))
shutil.copy2(profile/'mods/fabric-api-0.141.3+1.21.11.jar',run/'mods/fabric-api-0.141.3+1.21.11.jar')
for name in ['andy-native-body-0.1.0+1.21.11.jar','andy-native-body-0.1.0+1.21.11-observation-probe.jar']:
    shutil.copy2(root/'fabric/andy-native-body/build/libs'/name,run/'mods'/name)
command=json.loads((workspace/'tools/skin-render-probe/probe-launch.json').read_text())
for flag,value in {'--gameDir':str(run),'--username':'hud_probe','--uuid':'e517241e-d023-4cb5-b026-27d72f11cc3a','--accessToken':'0'}.items():command[command.index(flag)+1]=value
command[1:1]=['-Dandy.native.role=OPERATOR','-Dandy.observation.probe=true','-Dandy.native.socket='+str(run.parent/'probe.sock')]
server_log=(run.parent/'fake-body.log').open('w')
server=subprocess.Popen(['node',str(root/'tools/observational-hud-probe/fake-body.mjs')],cwd=root,stdout=server_log,stderr=subprocess.STDOUT)
try:
    for _ in range(50):
        if (run.parent/'probe.sock').exists():break
        if server.poll() is not None:raise RuntimeError('Fake BODY failed; inspect its log')
        time.sleep(.1)
    for reboot in [False,True]:
        args=command.copy()
        if reboot:args.insert(1,'-Dandy.observation.probe.reboot=true')
        log_path=run.parent/('reboot.log' if reboot else 'runtime.log')
        with log_path.open('w') as log:
            client=subprocess.Popen(args,cwd=run,stdout=log,stderr=subprocess.STDOUT)
            try:code=client.wait(timeout=170)
            except subprocess.TimeoutExpired:
                client.terminate();client.wait(timeout=10);raise RuntimeError('Isolated HUD client timed out')
        output=log_path.read_text()
        print('\n'.join(line for line in output.splitlines() if 'OBSERVATION_PROBE' in line))
        if code or 'OBSERVATION_PROBE PASS' not in output:raise RuntimeError(f'Runtime probe failed; inspect {log_path}')
    if '--hud-only' in sys.argv:
        print('HUD_ONLY_PROBE PASS mode cycling / live Top 4 ranking / persistence / route panels')
        raise SystemExit(0)
    result_path=run.parent/'body-rpc-result.json'
    result_path.unlink(missing_ok=True)
    body_command=command.copy()
    body_command[body_command.index('-Dandy.native.role=OPERATOR')]='-Dandy.native.role=BODY'
    body_command[body_command.index('-Dandy.native.socket='+str(run.parent/'probe.sock'))]='-Dandy.native.socket='+str(run.parent/'actual-body.sock')
    body_command.insert(1,'-Dandy.observation.probe.body=true')
    with (run.parent/'body-runtime.log').open('w') as log:
        client=subprocess.Popen(body_command,cwd=run,stdout=log,stderr=subprocess.STDOUT)
        try:
            result=subprocess.run(['node',str(root/'tools/observational-hud-probe/check-body-rpc.mjs')],cwd=root,capture_output=True,text=True,timeout=70)
            print(result.stdout)
            if result.returncode:raise RuntimeError(result.stderr)
            if client.wait(timeout=30):raise RuntimeError('BODY test client failed')
        finally:
            if client.poll() is None:client.terminate();client.wait(timeout=10)
finally:
    server.terminate();server.wait(timeout=10);server_log.close()

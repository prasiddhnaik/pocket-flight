"""Tern 27 | Undertow. Original 48 kHz stereo score and Foley, synchronized to the edit."""
from pathlib import Path
import json
import numpy as np
from scipy import signal as dsp
import soundfile as sf

R = 48000
D = 52
N = R * D
out = Path(__file__).resolve().parents[2] / 'output/tern-debut'
out.mkdir(parents=True, exist_ok=True)
passes=json.loads(Path(__file__).with_name("passes.json").read_text())
contacts=[p['contact']/24 for p in passes]
rng = np.random.default_rng(27032)
pi = np.pi
music = np.zeros((N, 2), np.float32)
foley = np.zeros_like(music)
space = np.zeros_like(music)
def clock(d):
    return np.arange(round(R*d))/R
def hz(m):
    return 440*2**((m-69)/12)
def env(t,attack,release):
    return np.minimum(1,t/attack)*np.minimum(1,(t[-1]-t)/release)
def band(t,lo,hi):
    a = dsp.sosfilt(dsp.butter(3,(lo,hi),btype='band',fs=R,output='sos'), rng.standard_normal(len(t)))
    return a/np.std(a)
def lay(start,a,level,pan=0,room=.12,bus=music):
    j=round(start*R)
    end=min(N-j,len(a))
    for k,side in enumerate([-1,1]):
        x=(a*level*np.sqrt(.5+.47*pan*side))[:end]
        bus[j:j+end,k]+=x
        if room: space[j:j+end,k]+=x*room

def hit(at,vol,big=False):
    t=clock(2.4 if big else .7)
    z=2*pi*((45 if big else 58)*t+3.4*(1-np.exp(-31*t)))
    v=np.sin(z)+.29*np.sin(2*z)+.09*np.sin(z*3.04)
    a=v*np.exp(-t*(2.34 if big else 8.8))
    a+=band(t,90,230)*np.exp(-t*11)*.53+band(t,1700,6500)*np.exp(-t*45)*.13
    lay(at,a*env(t,.001,.13),vol,room=.37 if big else .08)

def bell(at,note,gain,pan=0):
    t=clock(3.6);p=2*pi*hz(note)*t
    a=sum(np.sin(p*mul+np.sin(p*2)*.41*np.exp(-t*17))*amp*np.exp(-t*fade)
        for mul,amp,fade in [(1,1,1.75),(2.006,.35,2.56),(2.99,.14,4.1),(4.051,.11,5.7)])
    lay(at,a*env(t,.013,.48),gain,pan,.62)
def string(at,duration,note,gain,pan,pulse=False):
    t=clock(duration)
    f=hz(note);a=np.zeros(len(t))
    for detune in [-.0051,0,.0044]:
        p=2*pi*f*t*(1+detune)+.033*np.sin(2*pi*t*5.6)+rng.random()*2*pi
        a+=sum(np.sin(p*i)/i**1.34 for i in range(1,7))*.47
    a*=env(t,.046 if pulse else min(.81,duration*.32),.147 if pulse else min(1.08,duration*.4))
    a*=.88+.12*np.sin(t*5.2+pan*4)
    lay(at,a,gain,pan,.27)
def swell(at,dur,lo,hi,volume):
    t=clock(dur)
    for k in [-.72,.72]:
        a=band(t,lo,hi)*np.sin(t*pi/dur)**2.25
        lay(at,a,volume,k,.26)
# D minor, with a high open fifth carried through the changing harmony.
progression=[(26,45,52,53,57),(22,41,48,50,57),(29,41,48,52,57),(24,43,48,50,55),
             (26,45,50,53,60),(22,41,50,53,57),(24,43,48,52,57),(21,45,48,52,55),
             (26,38,45,53,57),(22,41,46,50,57),(24,43,48,50,55),(29,41,48,52,57),
             (26,45,50,53,57)]
for i,chord in enumerate(progression):
    at=i*4
    for j,note in enumerate(chord):
        string(at,4.88,note,[.135,.069,.052,.044,.038][j],[0,-.54,.52,-.79,.72][j])
    if 2<=i<12:
        for j in range(16):
            if (i<5 and j%2) or (i==11 and j>2): continue
            gain=(.096 if j%4==0 else .062)*(.51 if i<5 else 1)
            key=chord[[0,1,0,2,0,1,3,1][j%8]]
            string(at+j/4,.35,key+(12 if key<36 else 0),gain,.28*(-1)**j,True)
    if i in (1,3,4,5,6,7,9,10,11,12):
        string(at,4.44,chord[3]+12,.042,-.27)
        string(at+.21,4.32,chord[2]+12,.037,.49)
for at,note in [(1,69),(1.75,72),(2.5,76),(3,74),(5,69),(6.5,65),(8,64),(9,69),(10.5,72),(12.5,69),
                (15,69),(15.75,72),(16.5,76),(17,77),(18,81),(20.5,77),(22,76),(23.5,72),
                (25,69),(26,76),(39.5,76),(42,81),(44.5,77),(45.25,76),(46,72),(46.5,69),(48,74),(48.5,81)]:
    bell(at,note,.099 if at<24 or at>44 else .059,.44*np.sin(at))
for at in [3,7,10,12.5,14.5,18,21.5,24,27,contacts[0],31.5,contacts[1],35.75,contacts[2],40,contacts[3],44.5,48]:
    hit(at,.39 if at in (3,14.5,24,44.5,48) else .23,True)
    swell(at-.82,1.05,130,1600,.051)
for tick in range(32,176):
    at=tick*.25
    if tick%4==0 or tick%8==3 and at>16 or tick%8==6 and at>24: hit(at,.19)
    if tick%8==4 and at>16:
        t=clock(.65)
        lay(at,env(t,.002,.1)*np.exp(-t*9)*(band(t,550,4400)*.68+np.sin(2*pi*t*186)),.108,.16,.45)
    if at>20:
        t=clock(.125)
        lay(at,band(t,5800,11200)*np.exp(-t*38)*env(t,.001,.03),.027 if tick%2 else .016,(-1)**tick*.67,.08)
swell(10,5,1200,5700,.023);swell(22,5,800,6700,.034);swell(38,6.6,950,5600,.036)
# A slow engine spool is followed by long exterior passes and short interior transients.
def flyby(at,d,gain,sign=1,close=False):
    t=clock(d)
    u=t/d
    v=np.exp(-((u-.53)/(.132 if close else .26))**2)
    phase=2*pi*np.cumsum(114+58*(1-np.tanh((u-.49)*10))+2.5*np.sin(t*24))/R
    turb=(.4*np.sin(phase)+.15*np.sin(phase*4.07)+.071*np.sin(phase*7.84))
    roar=band(t,39,119)*.62+band(t,145,900)*.47+band(t,800,4000)*.17+band(t,4400,11400)*.061
    a=(roar+turb)*(.078+v*.93)*env(t,.23,.63)
    lay(at,a,gain,sign*np.tanh((u-.52)*6)*.87,.16,foley)
for a,d,g,p in [(0,7.8,.152,1),(11.5,5,.29,-1),(14,5.2,.38,1),(18,4.2,.24,-1),(20.9,3.7,.24,1),(23.8,3.4,.186,-1),
               (26,3.3,.215,-1),(30.36,3.1,.22,1),(34.3,3.2,.21,1),(38.8,3.45,.23,-1),(42.64,2.98,.43,-1),
               (44.3,4.1,.45,1),(46.7,4.99,.2,-1)]: flyby(a,d,g,p,a>42)
for k in (-.79,.79):
    t=clock(52)
    a=np.interp(t,[0,3,7,9,10,12,14,24,27,40,46,52],[.02,.077,.058,.02,.009,.009,.09,.052,.013,.04,.077,0.])
    lay(0,band(t,99,2850)*a*env(t,1.6,2.2),.52,k,.0,foley)
t=clock(12.3)
phase=2*pi*(238*t+7*t*t+144*np.log1p(np.exp(t-8)))
lay(0,(.3*np.sin(phase)+.19*np.sin(phase*2.017)+.068*np.sin(phase*3.01))*env(t,2.3,2.6),.065,.32,.18,foley)
for a,f in [(8.98,184),(9.08,121),(10.28,1186),(10.48,1491),(11.77,937),(17.62,110)]:
    t=clock(.19)
    bed=band(t,110,1930)*.75 if f<300 else 0
    lay(a,(np.sin(2*pi*f*t)+bed)*np.exp(-t*20)*env(t,.003,.028),.17 if f<300 else .065,.23,.24,foley)
t=clock(1.94)
lay(7.1,(band(t,280,2700)*.59+np.sin(2*pi*(t*460+18*t*t))*.15)*env(t,.24,.31),.095,-.3,.12,foley)
# Each follow shot has one unbroken passing sound and one low, rolling hit.
# The drones breaking up afterwards share its tail.
for i,shot in enumerate(passes):
    at=shot['release']/24
    end=shot['contact']/24
    sweep=shot['follow']/24
    sign=(-1)**i
    t=clock(end-at-.46)
    u=t/t[-1]
    a=(band(t,56,220)*.48+band(t,240,2300)*.51+band(t,2900,9300)*.24+.22*np.sin(2*pi*(t*122+138*np.log1p(5*t))))
    lay(at+.46,a*env(t,.034,.43)*(.28+.70*np.exp(-t*2)),.48,-sign*np.tanh((t-.23)*4)*.76,.18,foley)
    hit(at+.5,.35)
    t=clock(end-sweep+.16)
    u=t/t[-1]
    phase=2*pi*(640*t-127*t*t+3.5*np.sin(7*t))
    fly=(band(t,180,1120)*.49+band(t,1800,7200)*.24+.22*np.sin(phase)+.069*np.sin(phase*2.045))
    lay(sweep-.16,fly*env(t,.26,.19)*(.36+.64*(1.-u)**.62),.37,sign*(.58-u*.87),.23,foley)
    t=clock(2.25)
    pressure=np.sin(2*pi*(t*(33+2*i)+1.94*(1-np.exp(-32*t))))*np.exp(-t*2.83)
    onset=band(t,440,3500)*np.exp(-t*10.7)+band(t,1800,7100)*np.exp(-t*22)
    lay(end,.62*env(t,.005,.3)*(.84*pressure+.62*onset),.78,0,.27,foley)
    for side in [-.64,.64]:
        a=band(t,36,132)*np.exp(-1.86*t)+.56*band(t,206,928)*np.exp(-2.61*t)
        a+=.22*band(t,1800,5300)*np.exp(-2.04*t)*np.sin(10*t+side)**2
        lay(end,a*env(t,.019,.41),.42,side,.21,foley)
# Short diffuse stereo reflections and a longer tail on the pitched instruments.
mix=music+foley
for k in range(2):
    t=clock(3.1);imp=band(t,140,4550)*np.exp(-t*2.25)*env(t,.055,.3)
    imp/=np.linalg.norm(imp)
    mix[:,k]+=.69*dsp.oaconvolve(space[:,k],imp)[:N]
mix=dsp.sosfilt(dsp.butter(2,29,'highpass',fs=R,output='sos'),mix,axis=0)
mix=.9*np.tanh(1.36*mix)*env(clock(D),.4,1.56)[:,None]

# Score the two exhibition reels on a second pass. The surrounding material
# including the entire original action mix can then be lifted without retiming.
original=mix
for track in (foley,space,music):
    track.fill(0)
blocks=json.loads(Path(__file__).with_name("show.json").read_text())
assert [b['length'] for b in blocks]==[28,20]
# Crossing the water. Four-bar pulse, a drop under the bridge, an ascending
# octave figure into the vertical roll and a breath in the inverted cockpit.
# The return at sunset begins high and open. The last phrase broadens to half time.
for i,chord_index in enumerate([4,5,6,7,8,9,10,11,4,5,7,8]):
    at=i*4+.55+(2 if i>=7 else 0)
    chord=progression[chord_index]
    for j,note in enumerate(chord):
        string(at,4.66,note,[.135,.066,.059,.05,.042][j],[0,-.46,.47,-.67,.65][j])
    if i not in (3,6,9):
        for n in range(16):
            if i>=7 and n%2: continue
            key=chord[[0,1,2,1,0,3,1,2][n%8]]
            string(at+n*.25,.32,key+(12 if key<36 else 0),(.103 if n%4==0 else .066),.26*(-1)**n,True)
    if i in (0,1,4,5,7,8,9,10,11):
        string(at+.06,4.4,chord[2]+12,.052,-.72)
        string(at+.19,4.13,chord[3]+12,.046,.64)
    if i in (1,2,4,5,8,10,11):
        for k in [0,1,1.75,2,3,3.5]:
            hit(at+k,.23 if k%2==0 else .137)
        for n in range(8):
            t=clock(.26)
            lay(at+.25+n*.5,band(t,4600,11000)*np.exp(-t*25)*env(t,.001,.038),.022,(-1)**n*.54)
for t0,note in [(0,74),(1,69),(2.5,77),(4,74),(5.5,69),(6,65),(7.5,67),(8.25,72),(9,76),(10,79),
                (12,76),(13.75,69),(15,74),(15.75,76),(16.5,77),(17.5,81),(19,77),(20,81),
                (21.5,86),(23.5,79),(25,76),(26.75,72),(30,69),(30.75,72),(31.5,76),(32,77),
                (33.5,81),(35,74),(35.75,76),(36.5,77),(37,81),(39,86),(41,81),(42,76),
                (44,77),(45,74),(45.75,69),(46.5,65),(47.25,69)]:
    bell(t0+.55,note,.094 if t0<30 else .115,.43*np.cos(t0))
for cue in [0,4,7.5,10,13.65,15,17,19,21.5,23.5,30,32,35,39,44,46]:
    at=cue+.55
    if cue>0:swell(at-.86,1.16,125,2200,.052)
    hit(at,.35 if cue in [4,13.65,19,30,39,44] else .237,True)
for a,d,g,p in [(0,4.7,.27,-1),(4,4.1,.4,1),(7.35,4.8,.22,-1),(11.1,2.4,.18,1),
                (13.55,1.26,.29,-1),(15,4,.435,-1),(18.7,5.2,.36,1),(22.85,1.7,.25,1),
                (29.85,5.2,.24,-1),(30.95,4.1,.23,1),(34.8,3.1,.31,1),(36.16,3,.27,-1),
                (38.55,1.72,.27,-1),(42.7,4.5,.25,1),(44.5,3.3,.32,-1),(44.62,3.3,.31,1)]:
    flyby(a+.55,d,g,p,a in (13.55,15,44.5,44.62))
for side in [-.8,.8]:
    # Wind rolls from one ear to the other as the horizon turns.
    for a,d,g in [(.11,12.46,.045),(12.42,3.19,.016),(15.51,8.56,.059),
                  (23.94,5.1,.026),(30.25,9.31,.035),(39.54,4.95,.013),(44.48,4.94,.049)]:
        t=clock(d)
        pan=side*np.cos(1.2*t)
        lay(a,env(t,.42,.64)*(.68*band(t,76,1130)+.36*band(t,1500,5500)),g,pan,.1,foley)
    t=clock(3.36)
    lay(4.73,env(t,.72,1.17)*(.32*band(t,4500,11700)+.64*band(t,420,3300)),.098,side,.16,foley)
# A long sliding harmonic under the climb and a suspended high note at totality.
t=clock(4.92)
lay(19.34,env(t,1.39,.87)*np.sin(2*pi*(124*t+41*t*t)),.045,np.sin(2*t)*.8,.31,foley)
string(39.4,5.04,81,.044,.12)
swell(37,2.93,1270,6500,.048)
swell(40.2,5.18,450,4500,.05)
swell(45.5,4.1,86,1800,.046)
extra=music+foley
for k in range(2):
    t=clock(3.1)
    imp=band(t,140,4550)*np.exp(-t*2.25)*env(t,.055,.3)
    extra[:,k]+=.69*dsp.oaconvolve(space[:,k],imp/np.linalg.norm(imp))[:N]
extra=dsp.sosfilt(dsp.butter(2,29,'highpass',fs=R,output='sos'),extra,axis=0)
extra=.9*np.tanh(1.36*extra)
mix=original
for block,start in reversed(list(zip(blocks,[.55,30.55]))):
    seam=round(block['at']*R)
    width=block['length']*R
    pad=round(.36*R)
    ramp=np.sin(np.linspace(0,np.pi/2,pad))[:,None]**2
    take=extra[round(start*R)-pad:round(start*R)+width+pad].copy()
    take[:pad]=take[:pad]*ramp+mix[seam-pad:seam]*(1-ramp)
    take[-pad:]=take[-pad:]*(1-ramp)+mix[seam:seam+pad]*ramp
    mix=np.concatenate((mix[:seam-pad],take,mix[seam+pad:]))
assert len(mix)==R*100
sf.write(out/'Undertow.wav',mix,R,subtype='PCM_24')
print('Stereo mix',len(mix)/R,np.abs(mix).max(),np.sqrt(np.mean(mix**2)))

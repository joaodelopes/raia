# LUFS (BS.1770), pico, centro do espectro, parte em 2-5 kHz, e quanto se perde num altifalante de telemóvel (corte ~450 Hz)
import sys,glob,os,numpy as np
from scipy.io import wavfile
from scipy import signal as S
kb=[([1.53512485958697,-2.69169618940638,1.19839281085285],[1,-1.69065929318241,.73248077421585]),([1,-2,1],[1,-1.99004745483398,.99007225036621])]
def kw(x):
    for b,a in kb: x=S.lfilter(b,a,x,axis=0)
    return x
def blocks(x,w=.4,h=.1):
    k=kw(x)**2; c=np.vstack([np.zeros((1,2)),np.cumsum(k,0)]); n=int(w*48000); s=int(h*48000)
    i=np.arange(0,len(x)-n+1,s); p=((c[i+n]-c[i])/n).sum(1); return -.691+10*np.log10(p+1e-12)
def integ(l):
    l=l[l>-70]
    if not len(l): return -99
    p=10**(l/10); g=10*np.log10(p.mean())-10; return 10*np.log10(p[l>g].mean())
hp=S.butter(3,450,'high',fs=48000,output='sos')
print(f"{'':24}{'LUFS':>7}{'max.4s':>8}{'pico':>7}{'centro':>8}{'2-5k%':>7}{'telem.max':>10}{'perde':>7}")
for f in sorted(glob.glob(sys.argv[1]+'/*.wav')):
    if len(sys.argv)>2 and not any(q in f for q in sys.argv[2:]): continue
    _,x=wavfile.read(f); x=x/32768.; l=blocks(x); ph=S.sosfilt(hp,x,axis=0); lp=blocks(ph)
    fr,P=S.welch(x.mean(1),48000,nperseg=4096); P[fr<30]=0; T=P.sum()+1e-20
    print(f"{os.path.basename(f)[:-4]:24}{integ(l):7.1f}{l.max():8.1f}{20*np.log10(abs(x).max()+1e-9):7.1f}{(fr*P).sum()/T:8.0f}{100*P[(fr>2000)&(fr<5000)].sum()/T:7.0f}{lp.max():10.1f}{l.max()-lp.max():7.1f}")

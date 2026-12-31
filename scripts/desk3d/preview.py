"""Пробные кадры сцены: python preview.py [back front side mug laptop …] [--w 960] [--spp 64] → work/desk3d/prev/<имя>.png"""
import sys, os, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scene import *
A = sys.argv[1:]; opt = lambda k, d: type(d)(A[A.index(k)+1]) if k in A else d
W0, SPP = opt('--w', 960), opt('--spp', 64); t0 = time.time(); s, bulb = build(); setup(SPP); print(f'СЦЕНА {time.time()-t0:.1f}с', flush=True)
C = HINGE+UP*(SCR_0+SCR_H/2); LB = C-N*.014
def orb(a, r, h): return Vector((math.sin(a)*r, -math.cos(a)*r, h))
V = dict(back=(orb(math.pi*.807, 1.17, DESK+.242), LB-Vector((0, 0, .022)), .196, 34), front=(orb(0, -C.y+.74, C.z+.15), C-Vector((0, 0, .02)), 0, 34), side=(orb(math.pi*.42, 1.06, DESK+.30), C, .05, 34),
         mug=(MUG+Vector((-.09, -.26, .20)), MUG+Vector((0, 0, .045)), 0, 34), mugb=(MUG+Vector((-.02, .32, .13)), MUG+Vector((0, 0, .045)), 0, 34), deck=(Vector((.10, -.36, DESK+.26)), Vector((.03, .03, DESK)), 0, 34), lid=(Vector((.30, .62, DESK+.22)), LB, 0, 34), chess=(CHESS+Vector((.28, -.16, .26)), CHESS+Vector((0, 0, .015)), 0, 34), port=(Vector((.42, -.10, DESK+.08)), Vector((.17, .04, DESK+.01)), 0, 34))
os.makedirs(f'{W}/prev', exist_ok=True); cd = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cd); s.collection.objects.link(cam); s.camera = cam; cd.sensor_fit = 'VERTICAL'; cd.clip_start = .01
s.render.resolution_x, s.render.resolution_y = W0, round(W0/1.6); s.render.image_settings.file_format = 'PNG'
for n in [a for a in A if a in V] or list(V):
    p, t, sh, fov = V[n]; t = t.copy()
    if sh: f = (t-p); f.z = 0; f.normalize(); t -= f.cross(Vector((0, 0, 1)))*sh
    cam.location = p; cam.rotation_euler = (t-p).to_track_quat('-Z', 'Y').to_euler(); cd.angle_y = math.radians(fov); t1 = time.time(); s.render.filepath = f'{W}/prev/{n}.png'; bpy.ops.render.render(write_still=True); print(f'КАДР {n} {time.time()-t1:.1f}с', flush=True)

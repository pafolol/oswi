"""Approximate prominent parts from the re-imported glTF, in catalog axes."""
def add_details(entry, objects):
    from mathutils import Vector
    part=entry['id']
    details={
        'dht22':[('Mounting eye','cylinder','#e8e6df')],
        'ds18b20':[],
        'bme280':[('Metal sensor lid','box','#adb4ba')],
        'vl53l0x':[('Ranging module','box','#26282a'),('Infrared window','cylinder','#302a36')],
        'pir-hc-sr501':[('Timing adjustment','box','#215aa3')],
        'light-ldr-module':[('Phenolic photocell','cylinder','#a96947'),('Photosensitive film','cylinder','#d6ac81'),('LM393','box','#26282a')],
        'soil-moisture':[('Socket roof','box','#e8e5de'),('Socket floor','box','#e8e5de'),('TLC555','box','#282a29')],
        'mq2-gas':[('Six-terminal base','cylinder','#813c2e')],
        'line-follower-tcrt5000':[('Dual optical housing','box','#222528'),('Optical lens','cylinder','#373544')],
        'microphone-max4466':[('Deep-drawn microphone capsule','cylinder','#b5bdc3'),('Acoustic filter','cylinder','#39393b')],
        'load-cell-hx711':[('HX711','box','#252729')],
        'gps-neo6m':[('RF shield','box','#a4abb0'),('Backup cell','cylinder','#a6afb6')],
        'rfid-rc522':[('MFRC522','box','#26282a'),('Crystal resonator','box','#aab0b6')]
    }
    def append(group,shape,color):
        pts=[o.matrix_world@Vector(c) for o in group for c in o.bound_box]
        lo=[min(v[i] for v in pts) for i in range(3)]
        hi=[max(v[i] for v in pts) for i in range(3)]
        center=[(a+b)/2 for a,b in zip(lo,hi)];size=[b-a for a,b in zip(lo,hi)]
        entry['geometry'].append(dict(shape=shape,size=[round(size[i],3) for i in (0,2,1)],position=[round(center[0],3),round(center[2],3),round(-center[1],3)],color=color))
    def match(o,name):
        return o.name==name or (o.name.startswith(name+'.') and o.name[len(name)+1:].isdigit())
    for name,shape,color in details[part]+[('Trimmer body','box','#1259ae'),('Adjustment rotor','cylinder','#e1dfd8')]:
        for o in objects:
            if match(o,name):append([o],shape,color)
    spacers=[o for o in objects if match(o,'Insulator') or match(o,'Header spacer')]
    if spacers:append(spacers,'box','#343638')
    if spacers or part in ('dht22','ds18b20'):
        for o in objects:
            if o.name.startswith('Contact ') and len(o.data.vertices)<500:
                append([o],'box','#ba9659' if spacers else '#aeb5ba')

In an attempt to redue the amount of code people white I want to introduce 'materials'

eg 'create a material called glass'
or 'create a material called bot'

If you then 'create a bottle made of glass'
or 'create a glass bottle'
or 'create a glass'
or 'create a bunny made of bot'

we need to find the matching materials based on the name.
then attach those materials to the obj.materials
eg: obj.materials = ['glass','frozen','glowing']

Saving an objecte (material or not) should scan code and index the trigger word for obj.id

Examples of different triggers and one tick at the end:
```
if target of push then iwaspushed;
if second of pose then somethingonme;
if reacting to shout then iheardthat;
##tick: ...
```
If this were in one object we would store in trigger 'posh', 'pose' and 'shout' with the obj.id
We would also index in tick this obj.id

When finding reacting objects based on tick or trigger, if the triggered object is class:'material' then we need to find all objects linked to that material.
1. context.trigger = 'push'
2. look in trigger_P.json for 'push'
3. check each obj in 'push' for obj.code with 'if ... push then {blockname};`
4. if obj.class = 'material' then look in trigger_x.json for objs with the material
5. loop through all objs with the material
6. all triggable objects get triggered.

eg: 
a material called bot has code: 'if target of push then iwaspushed; ...'
create a bunny made of bot
so trigger_tick gets the material's id then gets the bunny's id and triggers its reaction to push.

Currently we have code asusming we need both obj.code and its materials.code merged into one cowscript, but I dont think we need this any more.

You can import a bunch of objects at once.

*** NOTE: You must be the only player logged in to avoid ID clashes.

Edit any object and past some json into the text area.

Prefix the json with this string 'json:'  eg:

```
json:[
  {"class":"bus","color":"darkslategrey"},
  {"class":"car", "info": "I call that kettle black"}
]
```
If loc is blank it defaults to the players current loc
If color is blank it gets a ransom color
If owner is not set it defaults to the player
Lock is automatically se unless oyu override with "lock":0,


The objects just need a location and a class as the bare minimum.

After imorting check console.log for the list of imported objects.

You need to 'look' as there is no UI reporting sucess or failure.

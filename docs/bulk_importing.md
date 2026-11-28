You can import a bunch of objects at once.

*** NOTE: You must be the only player logged in to avoid ID clashes.

Edit any object and past some json into the text area.

Prefix the json with this string 'json:'  eg:

```
json:[
  {"loc":"_2","class":"kettle","color":"black"},
  {"loc":"_2","class":"pot","color":"pink", "info": "I call that kettle black"}
]
```

The objects just need a location and a class as the bare minimum.

After imorting you need to 'look' as there is no UI reporting sucess or failure.
    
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

Info about each cowmand:
done already: new,get,if,var,set,update

json: [
  {"loc":"_15",class="cowmand", "name"="clear", "info"="Remove the host, hosthow and pose of this object"},
  {"loc":"_15",class="cowmand", "name"="unhost", "info"="Push everything that was hosted by this object off"},
  {"loc":"_15",class="cowmand", "name"="say", "info"="Simple message just in the current location for all to see"},
  {"loc":"_15",class="cowmand", "name"="call", "info"="Execute a command as if this object typed it themselves"},
  {"loc":"_15",class="cowmand", "name"="msg", "info"="Send a message to one or more players in oneor more locations"},
  {"loc":"_15",class="cowmand", "name"="copy", "info"="Copy an object"},
  {"loc":"_15",class="cowmand", "name"="foreach", "info"="Loop through a list of things and do stuff with each"},
  {"loc":"_15",class="cowmand", "name"="runsub", "info"="jump to a new block of code in the cowscript"},
  {"loc":"_15",class="cowmand", "name"="relook", "info"="Make the player look again and see what may have changed in their current location"},
  {"loc":"_15",class="cowmand", "name"="list", "info"="list everything in the location. Unlick look this showa just the class and name of each object on a new line, not formatted as sentences and paragraphs"},
  {"loc":"_15",class="cowmand", "name"="colorpicker", "info"="Opens the color picker so they user can choose a color of an object"},
  {"loc":"_15",class="cowmand", "name"="about", "info"="SHows a table of stats about cow right now"},
  {"loc":"_15",class="cowmand", "name"="examine", "info"="Read the info of an object without reading anything inside it"},
  {"loc":"_15",class="cowmand", "name"="read", "info"="Examine the object and all of the objects whtin it. Ideal for reading a book with chapers within it or a newspaper with atricles within it"},
  {"loc":"_15",class="cowmand", "name"="code", "info"="Opens the code window to edit an objects cowscript"},
  {"loc":"_15",class="cowmand", "name"="edit", "info"="Opens the editor to edit the info of an object"},
  {"loc":"_15",class="cowmand", "name"="find", "info"="Find all objcts that match the words and lists them. Can be used to find specific types of object in a location, like a random doorway or a random player"},
  {"loc":"_15",class="cowmand", "name"="go", "info"="Move an object from its current location through a doorway in the current location, with appropriate messages and step counting"},
  {"loc":"_15",class="cowmand", "name"="delete", "info"="Delete an object"},
  {"loc":"_15",class="cowmand", "name"="flush", "info"="Clears browser memory so fresh data is loaded from the server"},
  {"loc":"_15",class="cowmand", "name"="hibernate", "info"="Puts long-inacvtive players into deep sleep (hiden from view)"},
]
    
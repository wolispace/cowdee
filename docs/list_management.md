Lists are managed using the `load` and `save` cowmands. 
They are manipulated with the `loop` cowmand.

## load
Lists are stored in obj.info of the named object inside the actor.

`load script;`

This will look in the actor for an object class=script and populate the context.list with obj.info

The list is loaded into the context so it can be maniuplated with `loop`

we also set 
 - context.listpointer = 0; // start at line 0 in the array
 - context.listitem = the current line based on the listpointer

## loop

You can loop over the current context.list and perform actions:
[x] loop {number}; // sets listpointer to this number and listitem to that item
[x] loop random; // sets the listpointer to random, then sets listitem to that item
[x] loop incr; (or increment) // steps the listpointer on, rolling back to 0
[x] loop paste "new line of text to add to the bottom";
[x] loop shift; // removed the top line from the list and sets it on listitem, set listpointer = 0
[x] loop cut "phrase"; // cuts all lines from context.list matching "phrase"
[x] loop exec; (or call) // performs each line in sequence as if typed by the actor
[x] loop runsub {blockname}; // runs the named block with listitem set for each line

Increment the pointer

 `loop incr` or `loop increment`

This increments listpointer. 
If the pointer > list.length then reset back to 0
sets context.listitem based on current listpointer


```
load $actor's dialogue;
$listpointer = $actor's lastline; 
loop incr; 
say mumble "[$actor] mumbles '$listitem'";
# save the incremented pointer for next run
set $actor's lastline = $listpointer;
```
  
The listpointer can be saved to an object and loaded as needed

```
load $actor's script;
$listpointer = $target's lastline;
loop incr;
say mumble "[$actor] mumbles '$listitem'";
set $target's lastline to $pointer;
```

`loop paste "string"`

Adds a new item to the end of the list. Ideal for logging 
```
load $actors log;
loop paste "[$actor] did something interesting";
save $actor's log;
```

`loop shift`

Removes the 0th item from the list, places it in listItem and sets the pointer to 0
```
load $actors rolling;
loop shift;
# paste the top item onto the end of the list
loop paste $listitem;
save $actor's rolling;
```

`loop cut "phrase";`

Removes all lines that contain the phrase

A list of (fluffy cat, spiky dog, spiky cat, fluffy dog)
`list cut "spiky";`

We are left with (fluffy cat, fluffy dog)





## Save into a sub-object with the class specified

`save log;`

Find the first object class='log', if none found creates a obj class='log'
Converts the context.list array into a "\n" string 
writes over to the objects's info.


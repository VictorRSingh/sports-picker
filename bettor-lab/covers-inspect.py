import re,sys
s=open(sys.argv[1]).read()
for pat in ['nextGame-date','nextGame-','dateModified']:
 m=re.search(pat,s)
 if m:print(s[max(0,m.start()-700):m.start()+2200])
